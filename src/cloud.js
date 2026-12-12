/*
 * File: src/cloud.js
 * Author: Raghav Anand
 * Created: 2026-12-12
 * Purpose: All Firestore reads and writes for Family Checklist, in one place.
 *          App.jsx calls these functions; it never talks to Firestore directly.
 *
 * Data shape in Firestore:
 *   families/{FAMILY_ID}/lists/{listId}                 → { name, createdAt }
 *   families/{FAMILY_ID}/lists/{listId}/items/{itemId}  → { text, done, createdAt }
 *
 * The security rules (Firebase console) only let family emails read/write
 * anything under /families, so these calls fail for anyone else.
 */

// Firestore building blocks:
//   collection / doc → point at a folder of documents / one document
//   onSnapshot       → live updates: runs our callback now and on every change
//   query + orderBy  → read documents in a chosen order
//   limit            → read at most N documents
//   getDocs          → read once (no live updates)
//   addDoc / updateDoc / deleteDoc → create / change / remove one document
//   writeBatch       → group several writes so they succeed or fail together
import {
  collection,
  doc,
  onSnapshot,
  query,
  orderBy,
  limit,
  getDocs,
  addDoc,
  updateDoc,
  deleteDoc,
  writeBatch,
} from 'firebase/firestore'

// Our database connection, with the offline cache, from firebase.js.
import { db } from './firebase'

// One family for now. Every list lives under this ID.
const FAMILY_ID = 'anand-family'

// ---------- Paths ----------

// The folder of lists: families/anand-family/lists
function listsRef() {
  return collection(db, 'families', FAMILY_ID, 'lists')
}

// The folder of items inside one list: .../lists/{listId}/items
function itemsRef(listId) {
  return collection(db, 'families', FAMILY_ID, 'lists', listId, 'items')
}

// ---------- Live updates ----------

// Watch all lists, oldest first. Calls onChange([{ id, name }, ...])
// now, and again whenever anyone in the family adds, renames or deletes a list.
// Returns a function that stops watching (App.jsx calls it on sign-out).
export function watchLists(onChange, onError) {
  const q = query(listsRef(), orderBy('createdAt'))
  return onSnapshot(
    q,
    (snapshot) => {
      const lists = snapshot.docs.map((d) => ({ id: d.id, name: d.data().name }))
      onChange(lists)
    },
    onError // called if Firestore refuses (e.g. an email not in the rules)
  )
}

// Watch the items of one list, oldest first. Calls onChange([{ id, text, done }, ...]).
export function watchItems(listId, onChange, onError) {
  const q = query(itemsRef(listId), orderBy('createdAt'))
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map((d) => ({
        id: d.id,
        text: d.data().text,
        done: d.data().done,
      }))
      onChange(items)
    },
    onError
  )
}

// ---------- Lists ----------

// Create a list. Returns its new ID so the app can switch to it.
// createdAt uses the device clock (Date.now()) so ordering works offline too.
export async function addList(name) {
  const ref = await addDoc(listsRef(), { name: name, createdAt: Date.now() })
  return ref.id
}

// Rename a list.
export async function renameList(listId, name) {
  await updateDoc(doc(listsRef(), listId), { name: name })
}

// Delete a list AND its items.
// Firestore does not delete sub-folders automatically, so we remove
// every item first, then the list, all in one batch.
export async function deleteList(listId) {
  const items = await getDocs(itemsRef(listId))
  const batch = writeBatch(db)
  items.forEach((itemDoc) => batch.delete(itemDoc.ref))
  batch.delete(doc(listsRef(), listId))
  await batch.commit()
}

// ---------- Items ----------

// Add one or more items at once (the "milk, eggs, beans" case).
// "+ index" keeps them in the order typed, even within the same millisecond.
export async function addItems(listId, texts) {
  const batch = writeBatch(db)
  const now = Date.now()
  texts.forEach((text, index) => {
    const newItem = doc(itemsRef(listId)) // a new document with an auto-generated ID
    batch.set(newItem, { text: text, done: false, createdAt: now + index })
  })
  await batch.commit()
}

// Tick or untick an item.
export async function setItemDone(listId, itemId, done) {
  await updateDoc(doc(itemsRef(listId), itemId), { done: done })
}

// Change an item's text.
export async function renameItem(listId, itemId, text) {
  await updateDoc(doc(itemsRef(listId), itemId), { text: text })
}

// Delete one item.
export async function deleteItem(listId, itemId) {
  await deleteDoc(doc(itemsRef(listId), itemId))
}

// Delete several items at once ("Clear 2 ticked").
export async function deleteItems(listId, itemIds) {
  const batch = writeBatch(db)
  itemIds.forEach((itemId) => batch.delete(doc(itemsRef(listId), itemId)))
  await batch.commit()
}

// ---------- First sign-in ----------

// Does the family already have any lists in the cloud? (Reads at most 1.)
export async function hasCloudLists() {
  const snapshot = await getDocs(query(listsRef(), limit(1)))
  return !snapshot.empty
}

// Copy this device's lists (from localStorage) up to the cloud.
// Used once, on the first sign-in, when the family has no cloud lists yet.
// New IDs are created in the cloud; the order of lists and items is kept.
export async function uploadLocalLists(localLists) {
  const batch = writeBatch(db)
  const now = Date.now()
  localLists.forEach((list, listIndex) => {
    const newList = doc(listsRef())
    batch.set(newList, { name: list.name, createdAt: now + listIndex })
    list.items.forEach((item, itemIndex) => {
      const newItem = doc(itemsRef(newList.id))
      batch.set(newItem, { text: item.text, done: item.done, createdAt: now + itemIndex })
    })
  })
  await batch.commit()
}