/*
 * File:    src/App.jsx
 * Author:  Raghav Anand
 * Created: 2026-12-07
 * Purpose: Family Checklist, Week 1 Day 3.
 *          One list: add items, tick/untick them, delete them.
 *          Items live in memory only (a refresh clears them).
 *          Saving to the phone comes on Day 4.
 */

// useState lets a component remember values between screen redraws.
import { useState } from 'react'
// Styles for this screen (we replace this file in Step 3).
import './App.css'

function App() {
  // items = the list itself. Each item looks like { id, text, done }.
  // setItems = the ONLY way to change the list; React redraws after each change.
  const [items, setItems] = useState([])

  // newText = whatever is typed in the input box right now.
  const [newText, setNewText] = useState('')

  // Runs when the form is submitted (Add button or Enter key).
  function handleAdd(event) {
    // Stop the browser's default form behavior, which reloads the page.
    event.preventDefault()

    // Trim spaces from both ends; ignore empty input.
    const text = newText.trim()
    if (text === '') return

    // Build the new item. crypto.randomUUID() makes a unique id
    // so React can tell items apart, even two that both say "milk".
    const newItem = { id: crypto.randomUUID(), text: text, done: false }

    // Make a NEW array: all old items plus the new one at the end.
    // React only notices a change when it gets a new array, not an edited one.
    setItems([...items, newItem])

    // Clear the box, ready for the next item.
    setNewText('')
  }

  // Flip one item between ticked and not ticked.
  function toggleItem(id) {
    setItems(
      items.map((item) =>
        // For the matching item, copy it with done flipped; leave others as they are.
        item.id === id ? { ...item, done: !item.done } : item
      )
    )
  }

  // Remove one item: keep every item EXCEPT the one with this id.
  function deleteItem(id) {
    setItems(items.filter((item) => item.id !== id))
  }

  // How many items are still not ticked (shown under the title).
  const remaining = items.filter((item) => !item.done).length

  // Everything below is what appears on screen (JSX = HTML-like syntax inside JavaScript).
  return (
    <main className="app">
      <h1>Family Checklist</h1>

      {/* Summary line: a friendly message when empty, otherwise "X of Y left". */}
      <p className="summary">
        {items.length === 0
          ? 'Nothing on the list yet.'
          : `${remaining} of ${items.length} left`}
      </p>

      {/* The add form. onSubmit fires on the Add button AND on the Enter key. */}
      <form className="add-form" onSubmit={handleAdd}>
        <input
          type="text"
          value={newText}
          onChange={(e) => setNewText(e.target.value)}
          placeholder="Add anything: milk, passport, call plumber"
          aria-label="New item"
        />
        <button type="submit">Add</button>
      </form>

      {/* The list. items.map turns each item into one row on screen. */}
      <ul className="items">
        {items.map((item) => (
          // key tells React which row is which when the list changes.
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
    </main>
  )
}

// Lets main.jsx import this component and put it on the page.
export default App
