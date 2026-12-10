/*
 * File:    src/App.jsx
 * Author:  Raghav Anand
 * Created: 2026-12-07
 * Updated: 2026-12-09 (Week 2 Day 2: Sign in with Google)
 * Purpose: Family Checklist. Several lists (Groceries, Packing...).
 *          Each list: add, tick, edit, delete items; clear ticked.
 *          Lists: create, switch, rename, delete.
 *          Saves to the device. Moves old single-list data into "Groceries".
 *          Sign in / sign out with Google (lists still save on the device;
 *          syncing to Firestore comes next).
 */

import { useState, useEffect } from 'react'
// AUTH: Firebase sign-in functions.
//   onAuthStateChanged → tells us whenever someone signs in or out
//   signInWithPopup    → opens the Google account picker in a popup
//   signOut            → signs the current person out
import { onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth'
// AUTH: our own setup from src/firebase.js.
import { auth, provider } from './firebase'
import './App.css'

// Storage name for the current data shape (many lists).
const STORAGE_KEY = 'family-checklist.lists'
// Old storage name from the single-list version; only used for migration.
const OLD_KEY = 'family-checklist.items'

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

function App() {
  const [lists, setLists] = useState(loadLists)     // all lists
  const [activeId, setActiveId] = useState(null)    // list on screen (null = first)

  const [newText, setNewText] = useState('')        // "add item" box
  const [editingId, setEditingId] = useState(null)  // item being edited
  const [editText, setEditText] = useState('')      // text in the item edit box

  const [showNewList, setShowNewList] = useState(false)  // "create list" form open?
  const [newListName, setNewListName] = useState('')     // text in that form

  // Is the active list's name being edited, and the text in that box.
  const [renamingList, setRenamingList] = useState(false)
  const [renameText, setRenameText] = useState('')

  // AUTH: who is signed in (null = nobody), whether Firebase has finished
  // checking (it takes a moment on startup), and any sign-in error to show.
  const [user, setUser] = useState(null)
  const [authReady, setAuthReady] = useState(false)
  const [authError, setAuthError] = useState('')

  // The list on screen, and its items.
  const activeList = lists.find((list) => list.id === activeId) ?? lists[0]
  const items = activeList.items

  // Save whenever lists change; remove old single-list data once migrated.
  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(lists))
    localStorage.removeItem(OLD_KEY)
  }, [lists])

  // AUTH: listen for sign-in / sign-out once, when the app starts.
  // Firebase remembers you between visits, so a returning user shows as signed in.
  // The function it returns stops listening if the app ever closes this screen.
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser)   // a user object, or null if signed out
      setAuthReady(true)     // Firebase has answered; safe to show the right button
    })
    return unsubscribe
  }, [])

  // Replace the items of the list on screen; leave other lists alone.
  function updateItems(newItems) {
    setLists(
      lists.map((list) =>
        list.id === activeList.id ? { ...list, items: newItems } : list
      )
    )
  }

  // ---------- Sign in ----------

  // AUTH: open Google's account picker. "async/await" waits for the popup to finish.
  async function handleSignIn() {
    setAuthError('')
    try {
      await signInWithPopup(auth, provider)
      // No setUser here: onAuthStateChanged above notices the sign-in for us.
    } catch (error) {
      // Closing the popup on purpose isn't an error worth showing.
      if (error.code !== 'auth/popup-closed-by-user') {
        setAuthError(`Sign-in failed: ${error.code ?? error.message}`)
      }
    }
  }

  // AUTH: sign out. Lists stay on this device.
  async function handleSignOut() {
    setAuthError('')
    try {
      await signOut(auth)
    } catch (error) {
      setAuthError(`Sign-out failed: ${error.code ?? error.message}`)
    }
  }

  // ---------- Items ----------

  function handleAdd(event) {
    event.preventDefault()
    const parts = newText
      .split(',')
      .map((part) => part.trim())
      .filter((part) => part !== '')
    if (parts.length === 0) return
    const newItems = parts.map((text) => ({
      id: crypto.randomUUID(),
      text: text,
      done: false,
    }))
    updateItems([...items, ...newItems])
    setNewText('')
  }

  function toggleItem(id) {
    updateItems(
      items.map((item) =>
        item.id === id ? { ...item, done: !item.done } : item
      )
    )
  }

  function deleteItem(id) {
    updateItems(items.filter((item) => item.id !== id))
  }

  function clearTicked() {
    updateItems(items.filter((item) => !item.done))
  }

  function startEdit(item) {
    setEditingId(item.id)
    setEditText(item.text)
  }

  function saveEdit() {
    const text = editText.trim()
    if (text !== '') {
      updateItems(
        items.map((item) =>
          item.id === editingId ? { ...item, text: text } : item
        )
      )
    }
    setEditingId(null)
  }

  // ---------- Lists ----------

  // Switch lists; stop any item edit or rename in progress.
  function switchList(id) {
    setActiveId(id)
    setEditingId(null)
    setRenamingList(false)
  }

  function handleAddList(event) {
    event.preventDefault()
    const name = newListName.trim()
    if (name === '') return
    const list = makeList(name)
    setLists([...lists, list])
    setActiveId(list.id)
    setNewListName('')
    setShowNewList(false)
  }

  function deleteActiveList() {
    if (lists.length === 1) return
    const ok = window.confirm(`Delete "${activeList.name}" and all its items?`)
    if (!ok) return
    const rest = lists.filter((list) => list.id !== activeList.id)
    setLists(rest)
    setActiveId(rest[0].id)
    setRenamingList(false)
  }

  // Open the rename box with the current name filled in.
  function startRenameList() {
    setRenameText(activeList.name)
    setRenamingList(true)
  }

  // Save the new name (Enter or tapping elsewhere). Empty = keep the old name.
  function saveRenameList() {
    const name = renameText.trim()
    if (name !== '') {
      setLists(
        lists.map((list) =>
          list.id === activeList.id ? { ...list, name: name } : list
        )
      )
    }
    setRenamingList(false)
  }

  const remaining = items.filter((item) => !item.done).length
  const tickedCount = items.length - remaining

  return (
    <main className="app">
      <h1>Family Checklist</h1>

      {/* AUTH: sign-in bar. Three states: still checking, signed in, signed out.
          It reuses the existing "summary" and "rename-list" styles, so no CSS change tonight. */}
      <div className="auth-bar">
        {!authReady ? (
          <p className="summary">Checking sign-in…</p>
        ) : user ? (
          <>
            <p className="summary">
              Signed in as {user.displayName ?? user.email}
            </p>
            <button className="rename-list" onClick={handleSignOut}>
              Sign out
            </button>
          </>
        ) : (
          <button className="rename-list" onClick={handleSignIn}>
            Sign in with Google
          </button>
        )}
        {authError && <p className="summary">{authError}</p>}
      </div>

      {/* List tabs. The active tab can be tapped to rename it. */}
      <nav className="list-tabs" aria-label="Lists">
        {lists.map((list) =>
          // If this is the active list and we're renaming, show a text box instead of a tab.
          list.id === activeList.id && renamingList ? (
            <input
              key={list.id}
              className="tab tab-input"
              type="text"
              value={renameText}
              onChange={(e) => setRenameText(e.target.value)}
              onBlur={saveRenameList}                       // tapping elsewhere saves
              onKeyDown={(e) => {
                if (e.key === 'Enter') saveRenameList()     // Enter saves
              }}
              autoFocus
              aria-label="Rename list"
            />
          ) : (
            <button
              key={list.id}
              className={list.id === activeList.id ? 'tab active' : 'tab'}
              // Tapping the active tab renames it; tapping another tab switches to it.
              onClick={() =>
                list.id === activeList.id ? startRenameList() : switchList(list.id)
              }
              title={list.id === activeList.id ? 'Tap to rename' : undefined}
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

      <p className="summary">
        {items.length === 0
          ? `${activeList.name} is empty.`
          : `${activeList.name}: ${remaining} of ${items.length} left`}
      </p>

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

      <ul className="items">
        {items.map((item) => (
          <li key={item.id} className={item.done ? 'item done' : 'item'}>
            <input
              type="checkbox"
              checked={item.done}
              onChange={() => toggleItem(item.id)}
              aria-label={`Tick ${item.text}`}
            />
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

      {/* Buttons under the list. Rename list is always available. */}
      <div className="list-actions">
        {tickedCount > 0 && (
          <button className="clear-ticked" onClick={clearTicked}>
            Clear {tickedCount} ticked
          </button>
        )}
        <button className="rename-list" onClick={startRenameList}>
          Rename list
        </button>
        {lists.length > 1 && (
          <button className="delete-list" onClick={deleteActiveList}>
            Delete list
          </button>
        )}
      </div>
    </main>
  )
}

export default App