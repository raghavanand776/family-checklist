/*
 * File:    src/App.jsx
 * Author:  Raghav Anand
 * Created: 2026-12-07
 * Updated: 2026-12-15 (email in bar; popup can't open twice; sign in required to see lists)
 * Purpose: Family Checklist. Several lists (Groceries, Packing...).
 *          Each list: add, tick, edit, delete items; clear ticked.
 *          Lists: create, switch, rename, delete.
 *          Signed in:  the family's lists live in Firestore and sync live
 *                      across everyone's phones (works offline too).
 *          Signed out: a sign-in screen only (device lists are kept but hidden).
 *          First sign-in on a device: copies device lists up if the family has none.
 *          Each account can set a nickname, shown on items it adds or ticks.
 */

import { useState, useEffect } from 'react'
// Firebase sign-in functions.
import { onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth'
// Our own setup from src/firebase.js.
import { auth, provider } from './firebase'
// Every Firestore read/write lives in src/cloud.js.
// "* as cloud" means we call them as cloud.addItems(...), cloud.deleteItem(...), etc.
import * as cloud from './cloud'
import './App.css'

// Storage name for the current data shape (many lists).
const STORAGE_KEY = 'family-checklist.lists'
// Old storage name from the single-list version; only used for migration.
const OLD_KEY = 'family-checklist.items'
// Set once this device has done its first-sign-in check, so it never uploads twice.
const UPLOADED_KEY = 'family-checklist.uploaded'
// NEW (12/14b): longest nickname allowed, so it fits in the bar and under items.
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

// NEW (12/14b): the small grey line under an item, e.g. "added by Raghav · ticked by Kavya".
// Returns '' when there's nothing to show.
function itemMeta(item) {
  const parts = []
  if (item.addedBy) parts.push(`added by ${item.addedBy}`)
  if (item.done && item.doneBy) parts.push(`ticked by ${item.doneBy}`)
  return parts.join(' · ')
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
  // NEW (12/15b): true while the Google popup is open, so it can't be opened twice.
  const [signingIn, setSigningIn] = useState(false)

  // The family's lists and the items of the list on screen.
  // null = still loading; [] = loaded and empty.
  const [cloudLists, setCloudLists] = useState(null)
  const [cloudItems, setCloudItems] = useState(null)
  const [syncError, setSyncError] = useState('')

  // NEW (12/14b): my nickname from Firestore (null = none set),
  // whether the nickname box is open, and the text in it.
  const [nickname, setNicknameState] = useState(null)
  const [editingNickname, setEditingNickname] = useState(false)
  const [nicknameText, setNicknameText] = useState('')

  // Which lists to show. Signed in → cloud lists; signed out → device lists.
  const viewLists = user ? (cloudLists ?? []) : lists
  // The list on screen (or null when there are no lists yet).
  const activeList = viewLists.find((list) => list.id === activeId) ?? viewLists[0] ?? null
  // Its items. Cloud items come from their own live watcher below.
  const items = !activeList ? [] : user ? (cloudItems ?? []) : activeList.items
  // Small values the effects below depend on.
  const uid = user ? user.uid : null
  const activeCloudId = user && activeList ? activeList.id : null
  // UPDATED (12/14b): the name shown for me. Nickname if set, else my Google first name.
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

  // NEW (12/14b): while signed in, watch my nickname live (same on all my devices).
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

  // Replace the items of the device list on screen; leave other lists alone.
  function updateItems(newItems) {
    setLists(
      lists.map((list) =>
        list.id === activeList.id ? { ...list, items: newItems } : list
      )
    )
  }

  // ---------- Sign in ----------

  // UPDATED (12/15b): one popup at a time.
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

  // NEW (12/14b): open the nickname box with the current name filled in.
  function startNickname() {
    setNicknameText(nickname ?? '')
    setEditingNickname(true)
  }

  // NEW (12/14b): save on Enter or tapping elsewhere.
  // An empty box clears the nickname, so your Google first name shows again.
  function saveNickname() {
    const text = nicknameText.trim().slice(0, NICKNAME_MAX)
    if (text !== (nickname ?? '')) {
      run(cloud.setNickname(uid, text))
    }
    setEditingNickname(false)
  }

  // ---------- Items ----------
  // Each action checks "user". Signed in → cloud; signed out → device.

  function handleAdd(event) {
    event.preventDefault()
    const parts = newText
      .split(',')
      .map((part) => part.trim())
      .filter((part) => part !== '')
    if (parts.length === 0) return
    if (user) {
      // Pass my name (nickname or first name) so everyone sees who added it.
      run(cloud.addItems(activeList.id, parts, myName))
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
  // UPDATED (12/14b): ticking also saves who ticked it.
  function toggleItem(item) {
    if (user) {
      run(cloud.setItemDone(activeList.id, item.id, !item.done, myName))
    } else {
      updateItems(
        items.map((i) => (i.id === item.id ? { ...i, done: !i.done } : i))
      )
    }
  }

  function deleteItem(id) {
    if (user) {
      run(cloud.deleteItem(activeList.id, id))
    } else {
      updateItems(items.filter((item) => item.id !== id))
    }
  }

  function clearTicked() {
    if (user) {
      const tickedIds = items.filter((item) => item.done).map((item) => item.id)
      run(cloud.deleteItems(activeList.id, tickedIds))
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

  // ---------- Lists ----------

  function switchList(id) {
    setActiveId(id)
    setEditingId(null)
    setRenamingList(false)
  }

  function handleAddList(event) {
    event.preventDefault()
    const name = newListName.trim()
    if (name === '') return
    if (user) {
      // The new ID is made on the device, so we can switch to it right away.
      const { id, saved } = cloud.addList(name)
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

  function deleteActiveList() {
    if (viewLists.length <= 1) return
    const ok = window.confirm(`Delete "${activeList.name}" and all its items?`)
    if (!ok) return
    const rest = viewLists.filter((list) => list.id !== activeList.id)
    if (user) {
      run(cloud.deleteList(activeList.id))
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

  function saveRenameList() {
    const name = renameText.trim()
    if (name !== '') {
      if (user) {
        run(cloud.renameList(activeList.id, name))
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

      {/* Sign-in bar: status on the left, button on the right.
          NEW (12/14b): tap your name to set a nickname. */}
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
              {/* NEW (12/15): which Google account this is, on its own line under the name. */}
              {user.email && <span className="auth-email">{user.email}</span>}
            </p>
            <button className="auth-button" onClick={handleSignOut}>
              Sign out
            </button>
          </>
        ) : (
          <>
            {/* NEW (12/15c): signed out = a sign-in screen, not device lists. */}
            <p className="auth-status">Sign in to see your family's lists</p>
            {/* NEW (12/15b): disabled while the popup is open, and says so. */}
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

      {/* NEW (12/15c): everything below only shows when signed in.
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
                  {/* UPDATED (12/14b): "added by Raghav · ticked by Kavya" (cloud items only). */}
                  {itemMeta(item) && (
                    <span className="added-by">{itemMeta(item)}</span>
                  )}
                </div>
                <button
                  className="delete"
                  onClick={() => deleteItem(item.id)}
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
        </>
      )}
    </main>
  )
}

export default App