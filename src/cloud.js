/*
 * File: src/cloud.js
 * Author: Raghav Anand
 * Created: 2026-12-12
 * Updated: 2026-12-14 (items remember who added them: addedBy)
 * Purpose: All Firestore reads and writes for Family Checklist, in one place.
 *          App.jsx calls these functions; it never talks to Firestore directly.
 *
 * Data shape in Firestore:
 *   families/{FAMILY_ID}/lists/{listId}                 → { name, createdAt }
 *   families/{FAMILY_ID}/lists/{listId}/items/{itemId}  → { text, done, createdAt, addedBy? }
 *   (addedBy = first name of whoever added the item; older items don't have it)
 *
 * Offline note: Firestore applies every write to the local copy right away
 * and sends it when the connection is back. The promise a write returns only
 * finishes once the SERVER confirms it, so App.jsx never waits on it;
 * it only listens for errors.
 */

// Firestore building blocks:
//   collection / doc  → point at a folder of documents / one document
//   onSnapshot        → live updates: runs our callback now and on every change
//   query + orderBy   → read documents in a chosen order
//   limit             → read at most N documents
//   getDocs           → read once (server if online, else the local copy)
//   getDocsFromServer → read once from the server only (fails when offline)
//   setDoc / updateDoc / deleteDoc → create / change / remove one document
//   writeBatch        → group several writes so they succeed or fail together
import {
  collection,
  doc,
  onSnapshot,
  query,
  orderBy,
  limit,
  getDocs,
  getDocsFromServer,
  setDoc,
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
// Returns a function that stops watching.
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

// Watch the items of one list, oldest first.
// Calls onChange([{ id, text, done, addedBy }, ...]).
// UPDATED (12/14): addedBy is null for items added before this change.
export function watchItems(listId, onChange, onError) {
  const q = query(itemsRef(listId), orderBy('createdAt'))
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map((d) => ({
        id: d.id,
        text: d.data().text,
        done: d.data().done,
        addedBy: d.data().addedBy ?? null,
      }))
      onChange(items)
    },
    onError
  )
}

// ---------- Lists ----------

// Create a list. doc(listsRef()) makes the new ID on the device instantly,
// so the app can switch to the list right away, even offline.
// Returns { id, saved }: saved is the promise that finishes when the server confirms.
// createdAt uses the device clock (Date.now()) so ordering works offline too.
export function addList(name) {
  const ref = doc(listsRef())
  const saved = setDoc(ref, { name: name, createdAt: Date.now() })
  return { id: ref.id, saved: saved }
}

// Rename a list.
export function renameList(listId, name) {
  return updateDoc(doc(listsRef(), listId), { name: name })
}

// Delete a list AND its items.
// Firestore does not delete sub-folders automatically, so we remove
// every item first, then the list, all in one batch.
export async function deleteList(listId) {
  const items = await getDocs(itemsRef(listId))
  const batch = writeBatch(db)
  items.forEach((itemDoc) => batch.delete(itemDoc.ref))
  batch.delete(doc(listsRef(), listId))
  return batch.commit()
}

// ---------- Items ----------

// Add one or more items at once (the "milk, eggs, beans" case).
// "+ index" keeps them in the order typed, even within the same millisecond.
// UPDATED (12/14): addedBy = the first name of the person adding them.
export function addItems(listId, texts, addedBy) {
  const batch = writeBatch(db)
  const now = Date.now()
  texts.forEach((text, index) => {
    const newItem = doc(itemsRef(listId)) // a new document with an auto-generated ID
    batch.set(newItem, {
      text: text,
      done: false,
      createdAt: now + index,
      addedBy: addedBy,
    })
  })
  return batch.commit()
}

// Tick or untick an item.
export function setItemDone(listId, itemId, done) {
  return updateDoc(doc(itemsRef(listId), itemId), { done: done })
}

// Change an item's text.
export function renameItem(listId, itemId, text) {
  return updateDoc(doc(itemsRef(listId), itemId), { text: text })
}

// Delete one item.
export function deleteItem(listId, itemId) {
  return deleteDoc(doc(itemsRef(listId), itemId))
}

// Delete several items at once ("Clear 2 ticked").
export function deleteItems(listId, itemIds) {
  const batch = writeBatch(db)
  itemIds.forEach((itemId) => batch.delete(doc(itemsRef(listId), itemId)))
  return batch.commit()
}

// ---------- First sign-in ----------

// Does the family already have any lists? Asks the SERVER, never the local copy,
// because an empty local copy (new device, offline) would wrongly say "no".
// Offline this fails, and App.jsx simply tries again next time.
export async function hasCloudLists() {
  const snapshot = await getDocsFromServer(query(listsRef(), limit(1)))
  return !snapshot.empty
}

// Copy this device's lists (from localStorage) up to the cloud.
// Used once, on the first sign-in, when the family has no cloud lists yet.
// New IDs are created in the cloud; the order of lists and items is kept.
export function uploadLocalLists(localLists) {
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
  return batch.commit()
}
