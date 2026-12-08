/*
 * File:    src/App.jsx
 * Author:  Raghav Anand
 * Created: 2026-12-07
 * Updated: 2026-12-07 (Week 1 Day 4, part 2a: edit an item)
 * Purpose: Family Checklist. One list: add, tick, edit, delete.
 *          Saves to the device; comma input adds several items;
 *          "Clear ticked" removes all checked items.
 */

import { useState, useEffect } from 'react'
import './App.css'

// Name our list is saved under in the browser's storage.
const STORAGE_KEY = 'family-checklist.items'

// Read the saved list when the app opens; empty list if nothing saved or data is damaged.
function loadItems() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    return saved ? JSON.parse(saved) : []
  } catch {
    return []
  }
}

function App() {
  const [items, setItems] = useState(loadItems)   // the list, loaded once at startup
  const [newText, setNewText] = useState('')      // text in the "add" box

  // NEW: which item is being edited right now (its id), or null if none.
  const [editingId, setEditingId] = useState(null)
  // NEW: the text in the edit box while editing.
  const [editText, setEditText] = useState('')

  // Save to the device whenever the list changes.
  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items))
  }, [items])

  // Add one or more items (comma-separated).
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
    setItems([...items, ...newItems])
    setNewText('')
  }

  function toggleItem(id) {
    setItems(
      items.map((item) =>
        item.id === id ? { ...item, done: !item.done } : item
      )
    )
  }

  function deleteItem(id) {
    setItems(items.filter((item) => item.id !== id))
  }

  function clearTicked() {
    setItems(items.filter((item) => !item.done))
  }

  // NEW: start editing. Remember which item, and copy its text into the edit box.
  function startEdit(item) {
    setEditingId(item.id)
    setEditText(item.text)
  }

  // NEW: finish editing (Enter key, or tapping elsewhere).
  function saveEdit() {
    const text = editText.trim()
    // Only save if there's real text; an empty edit keeps the old text.
    if (text !== '') {
      setItems(
        items.map((item) =>
          item.id === editingId ? { ...item, text: text } : item
        )
      )
    }
    // Leave edit mode either way.
    setEditingId(null)
  }

  const remaining = items.filter((item) => !item.done).length
  const tickedCount = items.length - remaining

  return (
    <main className="app">
      <h1>Family Checklist</h1>

      <p className="summary">
        {items.length === 0
          ? 'Nothing on the list yet.'
          : `${remaining} of ${items.length} left`}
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
            {/* The checkbox now stands on its own; tap it to tick. */}
            <input
              type="checkbox"
              checked={item.done}
              onChange={() => toggleItem(item.id)}
              aria-label={`Tick ${item.text}`}
            />

            {/* NEW: if this item is being edited, show a text box; otherwise show the text. */}
            {editingId === item.id ? (
              <input
                className="edit-input"
                type="text"
                value={editText}
                onChange={(e) => setEditText(e.target.value)}
                onBlur={saveEdit}                     // tapping elsewhere saves
                onKeyDown={(e) => {
                  if (e.key === 'Enter') saveEdit()   // Enter saves
                }}
                autoFocus                             // cursor goes straight into the box
                aria-label="Edit item"
              />
            ) : (
              <span
                className="item-text"
                onClick={() => startEdit(item)}       // tap the text to edit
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

      {tickedCount > 0 && (
        <button className="clear-ticked" onClick={clearTicked}>
          Clear {tickedCount} ticked
        </button>
      )}
    </main>
  )
}

export default App