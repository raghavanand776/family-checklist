/*
 * File:    src/App.jsx
 * Author:  Raghav Anand
 * Created: 2026-12-07
 * Updated: 2026-12-15 (email in bar; popup fix; sign-in required; Recent activity with Undo)
 * Purpose: Family Checklist. Several lists (Groceries, Packing...).
 *          Each list: add, tick, edit, delete items; clear ticked.
 *          Lists: create, switch, rename, delete.
 *          Signed in:  the family's lists live in Firestore and sync live
 *                      across everyone's phones (works offline too).
 *          Signed out: a sign-in screen only (device lists are kept but hidden).
 *          First sign-in on a device: copies device lists up if the family has none.
 *          Each account can set a nickname, shown on items it adds or ticks.
 *          Recent activity: who added, ticked, deleted what, with Undo for deletes.
 */

import { useState, useEffect } from 'react'
// Firebase sign-in functions.
import { onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth'
// Our own setup from src/firebase.js.
import { auth, provider } from './firebase'
// Every Firestore read/write lives in src/cloud.js.
// "* as cloud" means we call them as cloud.addItems(...), cloud.removeItems(...), etc.
import * as cloud from './cloud'
import './App.css'

// Storage name for the current data shape (many lists).
const STORAGE_KEY = 'family-checklist.lists'
// Old storage name from the single-list version; only used for migration.
const OLD_KEY = 'family-checklist.items'
// Set once this device has done its first-sign-in check, so it never uploads twice.
const UPLOADED_KEY = 'family-checklist.uploaded'
// Longest nickname allowed, so it fits in the bar and under items.
const NICKNAME_MAX = 20

// Helper: build a new list.
function makeList(name, items = []) {
  return { id: crypto.randomUUID(), name: name, items: items }
}

// Load all lists when the app opens (new data → migrate old data → fresh start).
function loadLists() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    if (saved) {
      const lists = JSON.parse(saved)
      if (Array.isArray(lists) && lists.length > 0) return lists
    }
    const oldSaved = localStorage.getItem(OLD_KEY)
    const oldItems = oldSaved ? JSON.parse(oldSaved) : []
    return [makeList('Groceries', oldItems)]
  } catch {
    return [makeList('Groceries')]
  }
}

// Turn a Firestore error into a plain-English message.
// "permission-denied" means the security rules refused this account.
function friendlyError(error) {
  if (error.code === 'permission-denied') {
    return "This Google account isn't on the family list, so it can't see family lists."
  }
  return `Sync problem: ${error.code ?? error.message}`
}

// A short name for the signed-in person, used when they have no nickname.
// "Raghav Anand" → "Raghav". No Google name? Use the part of the email before @.
function firstNameOf(user) {
  if (!user) return null
  const fromName = user.displayName ? user.displayName.trim().split(' ')[0] : ''
  if (fromName) return fromName
  const fromEmail = user.email ? user.email.split('@')[0] : ''
  return fromEmail || 'Someone'
}

// The small grey line under an item, e.g. "added by Raghav · ticked by Kavya".
// Returns '' when there's nothing to show.
function itemMeta(item) {
  const parts = []
  if (item.addedBy) parts.push(`added by ${item.addedBy}`)
  if (item.done && item.doneBy) parts.push(`ticked by ${item.doneBy}`)
  return parts.join(' · ')
}

// NEW (12/15d): item names in quotes for the log: ["eggs", "butter"] → '"eggs", "butter"'.
function quoted(texts) {
  return texts.map((text) => `"${text}"`).join(', ')
}

// NEW (12/15d): turn a log entry into a sentence, e.g. 'Dad deleted "milk" from Costco run'.
// "switch" picks the sentence pattern that matches the entry's action.
function describeEntry(entry) {
  const { by, action, text, listName } = entry
  switch (action) {
    case 'added':
      return `${by} added ${text} to ${listName}`
    case 'ticked':
      return `${by} ticked ${text} in ${listName}`
    case 'unticked':
      return `${by} unticked ${text} in ${listName}`
    case 'deleted':
      return `${by} deleted ${text} from ${listName}`
    case 'cleared':
      return `${by} cleared ${text} from ${listName}`
    case 'created-list':
      return `${by} created the list ${text}`
    case 'renamed-list':
      return `${by} renamed ${listName} to ${text}`
    case 'deleted-list':
      return `${by} deleted the list ${text}`
    default:
      return `${by} ${action} ${text}`
  }
}

// NEW (12/15d): "8:15 PM" for today, "Dec 14, 8:15 PM" for earlier days.
function formatTime(at) {
  const when = new Date(at)
  const today = new Date()
  const sameDay = when.toDateString() === today.toDateString()
  return sameDay
    ? when.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
    : when.toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
}

function App() {
  const [lists, setLists] = useState(loadLists)     // this device's lists (kept, hidden when signed out)
  const [activeId, setActiveId] = useState(null)    // list on screen (null = first)

  const [newText, setNewText] = useState('')        // "add item" box
  const [editingId, setEditingId] = useState(null)  // item being edited
  const [editText, setEditText] = useState('')      // text in the item edit box

  const [showNewList, setShowNewList] = useState(false)  // "create list" form open?
  const [newListName, setNewListName] = useState('')     // text in that form

  // Is the active list's name being edited, and the text in that box.
  const [renamingList, setRenamingList] = useState(false)
  const [renameText, setRenameText] = useState('')

  // Who is signed in, whether Firebase has finished checking, any sign-in error.
  const [user, setUser] = useState(null)
  const [authReady, setAuthReady] = useState(false)
  const [authError, setAuthError] = useState('')
  // True while the Google popup is open, so it can't be opened twice.
  const [signingIn, setSigningIn] = useState(false)

  // The family's lists and the items of the list on screen.
  // null = still loading; [] = loaded and empty.
  const [cloudLists, setCloudLists] = useState(null)
  const [cloudItems, setCloudItems] = useState(null)
  const [syncError, setSyncError] = useState('')

  // My nickname from Firestore (null = none set),
  // whether the nickname box is open, and the text in it.
  const [nickname, setNicknameState] = useState(null)
  const [editingNickname, setEditingNickname] = useState(false)
  const [nicknameText, setNicknameText] = useState('')

  // NEW (12/15d): the family's recent activity, newest first.
  const [activity, setActivity] = useState([])

  // Which lists to show. Signed in → cloud lists; signed out → device lists.
  const viewLists = user ? (cloudLists ?? []) : lists
  // The list on screen (or null when there are no lists yet).
  const activeList = viewLists.find((list) => list.id === activeId) ?? viewLists[0] ?? null
  // Its items. Cloud items come from their own live watcher below.
  const items = !activeList ? [] : user ? (cloudItems ?? []) : activeList.items
  // Small values the effects below depend on.
  const uid = user ? user.uid : null
  const activeCloudId = user && activeList ? activeList.id : null
  // The name shown for me. Nickname if set, else my Google first name.
  const myName = nickname || firstNameOf(user)

  // Save device lists whenever they change; remove old single-list data once migrated.
  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(lists))
    localStorage.removeItem(OLD_KEY)
  }, [lists])

  // Listen for sign-in / sign-out once, when the app starts.
  // Switching between device and cloud lists resets what's on screen.
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser)
      setAuthReady(true)
      setActiveId(null)
      setEditingId(null)
      setRenamingList(false)
      setEditingNickname(false)
      setSyncError('')
    })
    return unsubscribe
  }, [])

  // While signed in, watch the family's lists live.
  useEffect(() => {
    if (!uid) {
      setCloudLists(null)
      return
    }
    const stop = cloud.watchLists(setCloudLists, (error) => setSyncError(friendlyError(error)))
    return stop
  }, [uid])

  // While signed in, watch my nickname live (same on all my devices).
  useEffect(() => {
    if (!uid) {
      setNicknameState(null)
      return
    }
    const stop = cloud.watchNickname(uid, setNicknameState, (error) =>
      setSyncError(friendlyError(error))
    )
    return stop
  }, [uid])

  // NEW (12/15d): while signed in, watch the family's recent activity live.
  useEffect(() => {
    if (!uid) {
      setActivity([])
      return
    }
    const stop = cloud.watchActivity(setActivity, (error) => setSyncError(friendlyError(error)))
    return stop
  }, [uid])

  // Watch the items of the list on screen. Switching lists swaps the watcher.
  useEffect(() => {
    if (!activeCloudId) {
      setCloudItems(null)
      return
    }
    setCloudItems(null) // show "loading" until the first answer arrives
    const stop = cloud.watchItems(activeCloudId, setCloudItems, (error) =>
      setSyncError(friendlyError(error))
    )
    return stop
  }, [activeCloudId])

  // First sign-in on this device. If the family has no cloud lists yet,
  // copy this device's lists up. Done once per device (UPLOADED_KEY).
  useEffect(() => {
    if (!uid) return
    if (localStorage.getItem(UPLOADED_KEY)) return
    cloud
      .hasCloudLists()
      .then((hasLists) => (hasLists ? null : cloud.uploadLocalLists(loadLists())))
      .then(() => localStorage.setItem(UPLOADED_KEY, 'yes'))
      .catch(() => {})
  }, [uid])

  // Start a cloud write without waiting for the server.
  // Firestore updates the screen right away; we only show an error if it fails.
  function run(promise) {
    promise.catch((error) => setSyncError(friendlyError(error)))
  }

  // NEW (12/15d): build a log entry for the list on screen.
  // logFor('deleted', '"milk"') → { by: 'Dad', action: 'deleted', text: '"milk"', listName: 'Costco run' }
  function logFor(action, text) {
    return { by: myName, action: action, text: text, listName: activeList.name }
  }

  // Replace the items of the device list on screen; leave other lists alone.
  function updateItems(newItems) {
    setLists(
      lists.map((list) =>
        list.id === activeList.id ? { ...list, items: newItems } : list
      )
    )
  }

  // ---------- Sign in ----------

  // One popup at a time.
  //   - if a popup is already open, a second click does nothing
  //   - closing the popup, or a cancelled duplicate popup, isn't shown as an error
  //   - "finally" turns the button back on whether sign-in worked or not
  async function handleSignIn() {
    if (signingIn) return
    setAuthError('')
    setSigningIn(true)
    try {
      await signInWithPopup(auth, provider)
    } catch (error) {
      const notReallyErrors = ['auth/popup-closed-by-user', 'auth/cancelled-popup-request']
      if (!notReallyErrors.includes(error.code)) {
        setAuthError(`Sign-in failed: ${error.code ?? error.message}`)
      }
    } finally {
      setSigningIn(false)
    }
  }

  async function handleSignOut() {
    setAuthError('')
    try {
      await signOut(auth)
    } catch (error) {
      setAuthError(`Sign-out failed: ${error.code ?? error.message}`)
    }
  }

  // ---------- Nickname ----------

  // Open the nickname box with the current name filled in.
  function startNickname() {
    setNicknameText(nickname ?? '')
    setEditingNickname(true)
  }

  // Save on Enter or tapping elsewhere.
  // An empty box clears the nickname, so your Google first name shows again.
  function saveNickname() {
    const text = nicknameText.trim().slice(0, NICKNAME_MAX)
    if (text !== (nickname ?? '')) {
      run(cloud.setNickname(uid, text))
    }
    setEditingNickname(false)
  }

  // ---------- Items ----------
  // Each action checks "user". Signed in → cloud (and logged); signed out → device.

  // UPDATED (12/15d): also logs 'Dad added "eggs", "butter" to fred meyer'.
  function handleAdd(event) {
    event.preventDefault()
    const parts = newText
      .split(',')
      .map((part) => part.trim())
      .filter((part) => part !== '')
    if (parts.length === 0) return
    if (user) {
      run(cloud.addItems(activeList.id, parts, myName, logFor('added', quoted(parts))))
    } else {
      const newItems = parts.map((text) => ({
        id: crypto.randomUUID(),
        text: text,
        done: false,
      }))
      updateItems([...items, ...newItems])
    }
    setNewText('')
  }

  // Takes the whole item, because the cloud needs to know its current "done".
  // UPDATED (12/15d): also logs "ticked" or "unticked".
  function toggleItem(item) {
    if (user) {
      const action = item.done ? 'unticked' : 'ticked'
      run(
        cloud.setItemDone(
          activeList.id,
          item.id,
          !item.done,
          myName,
          logFor(action, quoted([item.text]))
        )
      )
    } else {
      updateItems(
        items.map((i) => (i.id === item.id ? { ...i, done: !i.done } : i))
      )
    }
  }

  // UPDATED (12/15d): takes the whole item (not just its ID), and uses removeItems,
  // which logs the delete and keeps a copy for Undo.
  function deleteItem(item) {
    if (user) {
      run(cloud.removeItems(activeList.id, [item], logFor('deleted', quoted([item.text]))))
    } else {
      updateItems(items.filter((i) => i.id !== item.id))
    }
  }

  // UPDATED (12/15d): passes the ticked items themselves, so Undo can restore them all.
  function clearTicked() {
    if (user) {
      const ticked = items.filter((item) => item.done)
      const label = `${ticked.length} ticked item${ticked.length === 1 ? '' : 's'}`
      run(cloud.removeItems(activeList.id, ticked, logFor('cleared', label)))
    } else {
      updateItems(items.filter((item) => !item.done))
    }
  }

  function startEdit(item) {
    setEditingId(item.id)
    setEditText(item.text)
  }

  function saveEdit() {
    const text = editText.trim()
    if (text !== '') {
      if (user) {
        run(cloud.renameItem(activeList.id, editingId, text))
      } else {
        updateItems(
          items.map((item) =>
            item.id === editingId ? { ...item, text: text } : item
          )
        )
      }
    }
    setEditingId(null)
  }

  // NEW (12/15d): put deleted items back.
  // If their list was deleted meanwhile, there's nowhere to put them, so we say so.
  function handleUndo(entry) {
    const listStillThere = (cloudLists ?? []).some((list) => list.id === entry.undo.listId)
    if (!listStillThere) {
      setSyncError(`Can't undo: the list ${entry.listName} was deleted.`)
      return
    }
    run(cloud.undoDelete(entry, myName))
  }

  // ---------- Lists ----------

  function switchList(id) {
    setActiveId(id)
    setEditingId(null)
    setRenamingList(false)
  }

  // UPDATED (12/15d): also logs "created the list".
  function handleAddList(event) {
    event.preventDefault()
    const name = newListName.trim()
    if (name === '') return
    if (user) {
      // The new ID is made on the device, so we can switch to it right away.
      const log = { by: myName, action: 'created-list', text: quoted([name]), listName: name }
      const { id, saved } = cloud.addList(name, log)
      run(saved)
      setActiveId(id)
    } else {
      const list = makeList(name)
      setLists([...lists, list])
      setActiveId(list.id)
    }
    setNewListName('')
    setShowNewList(false)
  }

  // UPDATED (12/15d): also logs "deleted the list".
  function deleteActiveList() {
    if (viewLists.length <= 1) return
    const ok = window.confirm(`Delete "${activeList.name}" and all its items?`)
    if (!ok) return
    const rest = viewLists.filter((list) => list.id !== activeList.id)
    if (user) {
      run(cloud.deleteList(activeList.id, logFor('deleted-list', quoted([activeList.name]))))
    } else {
      setLists(rest)
    }
    setActiveId(rest[0].id)
    setRenamingList(false)
  }

  function startRenameList() {
    setRenameText(activeList.name)
    setRenamingList(true)
  }

  // UPDATED (12/15d): only saves (and logs) if the name actually changed.
  function saveRenameList() {
    const name = renameText.trim()
    if (name !== '' && name !== activeList.name) {
      if (user) {
        run(cloud.renameList(activeList.id, name, logFor('renamed-list', quoted([name]))))
      } else {
        setLists(
          lists.map((list) =>
            list.id === activeList.id ? { ...list, name: name } : list
          )
        )
      }
    }
    setRenamingList(false)
  }

  const remaining = items.filter((item) => !item.done).length
  const tickedCount = items.length - remaining

  // The line under the tabs, depending on what's loaded.
  let status
  if (user && cloudLists === null) {
    status = 'Loading family lists…'
  } else if (!activeList) {
    status = 'No lists yet. Tap + List to start one.'
  } else if (user && cloudItems === null) {
    status = `${activeList.name}: loading…`
  } else if (items.length === 0) {
    status = `${activeList.name} is empty.`
  } else {
    status = `${activeList.name}: ${remaining} of ${items.length} left`
  }

  return (
    <main className="app">
      <h1>Family Checklist</h1>

      {/* Sign-in bar: status on the left, button on the right. Tap your name for a nickname. */}
      <div className="auth-bar">
        {!authReady ? (
          <p className="auth-status">Checking sign-in…</p>
        ) : user ? (
          <>
            <p className="auth-status">
              Signed in as{' '}
              {editingNickname ? (
                <input
                  className="nickname-input"
                  type="text"
                  value={nicknameText}
                  onChange={(e) => setNicknameText(e.target.value)}
                  onBlur={saveNickname}                         // tapping elsewhere saves
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') saveNickname()       // Enter saves
                    if (e.key === 'Escape') setEditingNickname(false) // Esc cancels
                  }}
                  maxLength={NICKNAME_MAX}
                  placeholder={firstNameOf(user)}
                  autoFocus
                  aria-label="Nickname"
                />
              ) : (
                <button
                  className="name-button"
                  onClick={startNickname}
                  title="Tap to set a nickname"
                >
                  {myName}
                </button>
              )}{' '}
              · Family lists, synced
              {/* Which Google account this is, on its own line under the name. */}
              {user.email && <span className="auth-email">{user.email}</span>}
            </p>
            <button className="auth-button" onClick={handleSignOut}>
              Sign out
            </button>
          </>
        ) : (
          <>
            {/* Signed out = a sign-in screen, not device lists. */}
            <p className="auth-status">Sign in to see your family's lists</p>
            {/* Disabled while the popup is open, and says so. */}
            <button
              className="auth-button primary"
              onClick={handleSignIn}
              disabled={signingIn}
            >
              {signingIn ? 'Opening Google…' : 'Sign in with Google'}
            </button>
          </>
        )}
        {authError && <p className="auth-message">{authError}</p>}
        {syncError && <p className="auth-message">{syncError}</p>}
      </div>

      {/* Everything below only shows when signed in.
          <> ... </> is a "fragment": it groups these parts without adding a box on screen. */}
      {user && (
        <>
          {/* List tabs. The active tab can be tapped to rename it. */}
          <nav className="list-tabs" aria-label="Lists">
            {viewLists.map((list) =>
              list.id === activeList?.id && renamingList ? (
                <input
                  key={list.id}
                  className="tab tab-input"
                  type="text"
                  value={renameText}
                  onChange={(e) => setRenameText(e.target.value)}
                  onBlur={saveRenameList}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') saveRenameList()
                  }}
                  autoFocus
                  aria-label="Rename list"
                />
              ) : (
                <button
                  key={list.id}
                  className={list.id === activeList?.id ? 'tab active' : 'tab'}
                  onClick={() =>
                    list.id === activeList?.id ? startRenameList() : switchList(list.id)
                  }
                  title={list.id === activeList?.id ? 'Tap to rename' : undefined}
                >
                  {list.name}
                </button>
              )
            )}
            <button className="tab add-tab" onClick={() => setShowNewList(true)}>
              + List
            </button>
          </nav>

          {showNewList && (
            <form className="add-form" onSubmit={handleAddList}>
              <input
                type="text"
                value={newListName}
                onChange={(e) => setNewListName(e.target.value)}
                placeholder="New list name, e.g. Packing"
                aria-label="New list name"
                autoFocus
              />
              <button type="submit">Create</button>
              <button
                type="button"
                className="cancel"
                onClick={() => {
                  setShowNewList(false)
                  setNewListName('')
                }}
              >
                Cancel
              </button>
            </form>
          )}

          <p className="summary">{status}</p>

          {/* The add box and buttons only show when there is a list to work on. */}
          {activeList && (
            <form className="add-form" onSubmit={handleAdd}>
              <input
                type="text"
                value={newText}
                onChange={(e) => setNewText(e.target.value)}
                placeholder="Add anything, or several: milk, eggs, beans"
                aria-label="New item"
              />
              <button type="submit">Add</button>
            </form>
          )}

          <ul className="items">
            {items.map((item) => (
              <li key={item.id} className={item.done ? 'item done' : 'item'}>
                <input
                  type="checkbox"
                  checked={item.done}
                  onChange={() => toggleItem(item)}
                  aria-label={`Tick ${item.text}`}
                />
                {/* item-body stacks the text (or edit box) and the "added by / ticked by" line. */}
                <div className="item-body">
                  {editingId === item.id ? (
                    <input
                      className="edit-input"
                      type="text"
                      value={editText}
                      onChange={(e) => setEditText(e.target.value)}
                      onBlur={saveEdit}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') saveEdit()
                      }}
                      autoFocus
                      aria-label="Edit item"
                    />
                  ) : (
                    <span
                      className="item-text"
                      onClick={() => startEdit(item)}
                      title="Tap to edit"
                    >
                      {item.text}
                    </span>
                  )}
                  {/* "added by Raghav · ticked by Kavya" */}
                  {itemMeta(item) && (
                    <span className="added-by">{itemMeta(item)}</span>
                  )}
                </div>
                {/* UPDATED (12/15d): passes the whole item, not just its ID. */}
                <button
                  className="delete"
                  onClick={() => deleteItem(item)}
                  aria-label={`Delete ${item.text}`}
                >
                  ✕
                </button>
              </li>
            ))}
          </ul>

          {activeList && (
            <div className="list-actions">
              {tickedCount > 0 && (
                <button className="clear-ticked" onClick={clearTicked}>
                  Clear {tickedCount} ticked
                </button>
              )}
              <button className="rename-list" onClick={startRenameList}>
                Rename list
              </button>
              {viewLists.length > 1 && (
                <button className="delete-list" onClick={deleteActiveList}>
                  Delete list
                </button>
              )}
            </div>
          )}

          {/* NEW (12/15d): Recent activity. <details> opens and closes on tap by itself. */}
          <details className="activity">
            <summary>Recent activity</summary>
            {activity.length === 0 ? (
              <p className="summary">Nothing yet.</p>
            ) : (
              <ul className="activity-list">
                {activity.map((entry) => (
                  <li key={entry.id} className="activity-entry">
                    <span className="activity-text">
                      {describeEntry(entry)}
                      {entry.undoneBy && (
                        <span className="activity-undone"> · undone by {entry.undoneBy}</span>
                      )}
                    </span>
                    <span className="activity-time">{formatTime(entry.at)}</span>
                    {/* Undo only for deletes that haven't been undone yet. */}
                    {entry.undo && !entry.undoneBy && (
                      <button className="undo-button" onClick={() => handleUndo(entry)}>
                        Undo
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </details>
        </>
      )}
    </main>
  )
}

export default App