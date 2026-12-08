/*
 * File:    src/App.jsx
 * Author:  Raghav Anand
 * Created: 2026-12-07
 * Updated: 2026-12-07 (Week 1 Day 4, part 2b: multiple lists)
 * Purpose: Family Checklist. Several lists (Groceries, Packing...).
 *          Each list: add, tick, edit, delete items; clear ticked.
 *          Saves to the device. Moves old single-list data into "Groceries".
 */

import { useState, useEffect } from 'react'
import './App.css'

// NEW storage name for the new data shape (many lists).
const STORAGE_KEY = 'family-checklist.lists'
// The OLD storage name from part 1 (one list of items). Only used for migration.
const OLD_KEY = 'family-checklist.items'

// Helper: build a new, empty (or pre-filled) list.
function makeList(name, items = []) {
  return { id: crypto.randomUUID(), name: name, items: items }
}

// Load all lists when the app opens.
function loadLists() {
  try {
    // 1) Normal case: lists saved in the new shape.
    const saved = localStorage.getItem(STORAGE_KEY)
    if (saved) {
      const lists = JSON.parse(saved)
      if (Array.isArray(lists) && lists.length > 0) return lists
    }
    // 2) MIGRATION: no new data yet, but old single-list items exist.
    //    Move them into a "Groceries" list so nothing is lost.
    const oldSaved = localStorage.getItem(OLD_KEY)
    const oldItems = oldSaved ? JSON.parse(oldSaved) : []
    return [makeList('Groceries', oldItems)]
  } catch {
    // 3) Data missing or damaged: start fresh with one empty list.
    return [makeList('Groceries')]
  }
}

function App() {
  // All lists, loaded once at startup.
  const [lists, setLists] = useState(loadLists)
  // Which list is showing (its id). null = "just show the first one".
  const [activeId, setActiveId] = useState(null)

  const [newText, setNewText] = useState('')       // "add item" box
  const [editingId, setEditingId] = useState(null) // item being edited
  const [editText, setEditText] = useState('')     // text in the edit box

  // NEW: the "create a list" form.
  const [showNewList, setShowNewList] = useState(false)
  const [newListName, setNewListName] = useState('')

  // The list on screen. If activeId doesn't match anything, fall back to the first list.
  const activeList = lists.find((list) => list.id === activeId) ?? lists[0]
  // The items of the list on screen. Everything below works on these.
  const items = activeList.items

  // Save all lists whenever they change; remove the old single-list data once migrated.
  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(lists))
    localStorage.removeItem(OLD_KEY)
  }, [lists])

  // NEW: replace the items of the list on screen, leave the other lists alone.
  // All the item functions below call this instead of the old setItems.
  function updateItems(newItems) {
    setLists(
      lists.map((list) =>
        list.id === activeList.id ? { ...list, items: newItems } : list
      )
    )
  }

  // ---------- Items (same as before, now using updateItems) ----------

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

  // ---------- Lists (all NEW) ----------

  // Switch to another list; stop any edit in progress.
  function switchList(id) {
    setActiveId(id)
    setEditingId(null)
  }

  // Create a list from the "new list" form and switch to it.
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

  // Delete the list on screen, after asking. Always keep at least one list.
  function deleteActiveList() {
    if (lists.length === 1) return
    const ok = window.confirm(`Delete "${activeList.name}" and all its items?`)
    if (!ok) return
    const rest = lists.filter((list) => list.id !== activeList.id)
    setLists(rest)
    setActiveId(rest[0].id)
  }

  const remaining = items.filter((item) => !item.done).length
  const tickedCount = items.length - remaining

  return (
    <main className="app">
      <h1>Family Checklist</h1>

      {/* NEW: list tabs. The active one is highlighted. */}
      <nav className="list-tabs" aria-label="Lists">
        {lists.map((list) => (
          <button
            key={list.id}
            className={list.id === activeList.id ? 'tab active' : 'tab'}
            onClick={() => switchList(list.id)}
          >
            {list.name}
          </button>
        ))}
        <button className="tab add-tab" onClick={() => setShowNewList(true)}>
          + List
        </button>
      </nav>

      {/* NEW: "create a list" form, shown only after tapping + List. */}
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

      {/* Buttons under the list: Clear ticked (if any) and Delete list (if more than one list). */}
      <div className="list-actions">
        {tickedCount > 0 && (
          <button className="clear-ticked" onClick={clearTicked}>
            Clear {tickedCount} ticked
          </button>
        )}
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
