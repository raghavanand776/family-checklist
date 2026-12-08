/*
 * File:    src/App.jsx
 * Author:  Raghav Anand
 * Created: 2026-12-07
 * Updated: 2026-12-07 (Week 1 Day 4, part 1)
 * Purpose: Family Checklist. One list: add, tick, delete.
 *          NEW: saves to the device (survives refresh),
 *               comma-separated input adds several items,
 *               "Clear ticked" removes all checked items.
 */

// useEffect runs code AFTER the screen updates; we use it to save the list.
import { useState, useEffect } from 'react'
import './App.css'

// The name our list is saved under in the browser's storage.
// Like a file name; changing it would start a fresh, empty list.
const STORAGE_KEY = 'family-checklist.items'

// Read the saved list when the app opens.
// try/catch: if the saved data is missing or damaged, start with an empty list
// instead of crashing the app.
function loadItems() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY)  // text, or null if nothing saved
    return saved ? JSON.parse(saved) : []            // turn text back into a list
  } catch {
    return []
  }
}

function App() {
  // Passing loadItems (no parentheses) tells React to call it ONCE, at startup,
  // to get the starting list. Before, the list always started empty.
  const [items, setItems] = useState(loadItems)

  const [newText, setNewText] = useState('')

  // Save every time items changes.
  // [items] at the end = "run this whenever items changes".
  useEffect(() => {
    // localStorage only stores text, so turn the list into text (JSON) first.
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items))
  }, [items])

  function handleAdd(event) {
    event.preventDefault()

    // NEW: split on commas, so "milk, eggs, beans" becomes three items.
    // trim() removes spaces; filter() drops empty pieces like "milk,,eggs".
    const parts = newText
      .split(',')
      .map((part) => part.trim())
      .filter((part) => part !== '')

    if (parts.length === 0) return   // nothing real was typed

    // One new item per piece.
    const newItems = parts.map((text) => ({
      id: crypto.randomUUID(),
      text: text,
      done: false,
    }))

    // Old items, then all the new ones. The ... "spreads" each list into the new one.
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

  // NEW: remove every ticked item in one go.
  function clearTicked() {
    setItems(items.filter((item) => !item.done))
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
            <label>
              <input
                type="checkbox"
                checked={item.done}
                onChange={() => toggleItem(item.id)}
              />
              <span>{item.text}</span>
            </label>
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

      {/* NEW: only show the button when at least one item is ticked. */}
      {tickedCount > 0 && (
        <button className="clear-ticked" onClick={clearTicked}>
          Clear {tickedCount} ticked
        </button>
      )}
    </main>
  )
}

export default App
