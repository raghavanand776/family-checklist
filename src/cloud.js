/*
 * File: src/cloud.js
 * Author: Raghav Anand
 * Created: 2026-12-12
 * Updated: 2026-12-15 (activity log: who did what, with Undo for deleted items)
 * Purpose: All Firestore reads and writes for Family Checklist, in one place.
 *          App.jsx calls these functions; it never talks to Firestore directly.
 *
 * Data shape in Firestore:
 *   families/{FAMILY_ID}/lists/{listId}                 → { name, createdAt }
 *   families/{FAMILY_ID}/lists/{listId}/items/{itemId}  → { text, done, createdAt, addedBy?, doneBy? }
 *   families/{FAMILY_ID}/members/{uid}                  → { nickname }
 *   families/{FAMILY_ID}/activity/{entryId}             → { by, action, text, listName, at,
 *                                                           undo?, undoneBy? }
 *   (addedBy / doneBy = the name shown at the time; older items may not have them)
 *
 * NEW (12/15) Activity log: most write functions take an optional "log" at the end.
 * When given, the change AND its log entry are saved in one batch, so they
 * succeed or fail together. Without it, they work exactly as before.
 *
 * Offline note: Firestore applies every write to the local copy right away
 * and sends it when the connection is back. The promise a write returns only
 * finishes once the SERVER confirms it, so App.jsx never waits on it;
 * it only listens for errors.
 */

// Firestore building blocks:
//   collection / doc  → point at a folder of documents / one document
//   onSnapshot        → live updates: runs our callback now and on every change
//   query + orderBy   → read documents in a chosen order ('desc' = newest first)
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

// NEW (12/15): how many activity entries the app shows.
const ACTIVITY_SHOWN = 20

// ---------- Paths ----------

// The folder of lists: families/anand-family/lists
function listsRef() {
  return collection(db, 'families', FAMILY_ID, 'lists')
}

// The folder of items inside one list: .../lists/{listId}/items
function itemsRef(listId) {
  return collection(db, 'families', FAMILY_ID, 'lists', listId, 'items')
}

// One family member's settings: families/anand-family/members/{uid}
// uid = the permanent Firebase ID of a Google account (the "User UID" in the console).
function memberDoc(uid) {
  return doc(db, 'families', FAMILY_ID, 'members', uid)
}

// NEW (12/15): the activity log folder: families/anand-family/activity
function activityRef() {
  return collection(db, 'families', FAMILY_ID, 'activity')
}

// NEW (12/15): add one log entry to a batch (saved only when the batch commits).
// "log" looks like { by: 'Dad', action: 'deleted', text: '"milk"', listName: 'Costco run' }.
// No log given → nothing added, so old callers behave exactly as before.
function addLog(batch, log) {
  if (!log) return
  batch.set(doc(activityRef()), { ...log, at: Date.now() })
}

// NEW (12/15): the fields of an item we keep so a delete can be undone.
// Firestore refuses "undefined", so missing values become null.
function itemForUndo(item) {
  return {
    id: item.id,
    text: item.text,
    done: item.done,
    createdAt: item.createdAt ?? Date.now(),
    addedBy: item.addedBy ?? null,
    doneBy: item.doneBy ?? null,
  }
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
// Calls onChange([{ id, text, done, createdAt, addedBy, doneBy }, ...]).
// UPDATED (12/15): also returns createdAt, so an undone delete goes back to its old spot.
export function watchItems(listId, onChange, onError) {
  const q = query(itemsRef(listId), orderBy('createdAt'))
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map((d) => ({
        id: d.id,
        text: d.data().text,
        done: d.data().done,
        createdAt: d.data().createdAt,
        addedBy: d.data().addedBy ?? null,
        doneBy: d.data().doneBy ?? null,
      }))
      onChange(items)
    },
    onError
  )
}

// Watch my own nickname. Calls onChange("Dad") or onChange(null).
// Live, so a change on my phone shows on my laptop too.
export function watchNickname(uid, onChange, onError) {
  return onSnapshot(
    memberDoc(uid),
    (snapshot) => {
      const nickname = snapshot.exists() ? snapshot.data().nickname : null
      onChange(nickname || null)
    },
    onError
  )
}

// NEW (12/15): watch the newest activity entries, newest first.
// Calls onChange([{ id, by, action, text, listName, at, undo, undoneBy }, ...]).
export function watchActivity(onChange, onError) {
  const q = query(activityRef(), orderBy('at', 'desc'), limit(ACTIVITY_SHOWN))
  return onSnapshot(
    q,
    (snapshot) => {
      const entries = snapshot.docs.map((d) => ({
        id: d.id,
        by: d.data().by,
        action: d.data().action,
        text: d.data().text,
        listName: d.data().listName,
        at: d.data().at,
        undo: d.data().undo ?? null,
        undoneBy: d.data().undoneBy ?? null,
      }))
      onChange(entries)
    },
    onError
  )
}

// Save my nickname. { merge: true } creates the document if needed
// and only touches the nickname field.
export function setNickname(uid, nickname) {
  return setDoc(memberDoc(uid), { nickname: nickname }, { merge: true })
}

// ---------- Lists ----------
// UPDATED (12/15): each takes an optional "log" and saves it in the same batch.

// Create a list. The new ID is made on the device, so the app can switch to it
// right away, even offline. Returns { id, saved }: saved finishes when the server confirms.
export function addList(name, log) {
  const ref = doc(listsRef())
  const batch = writeBatch(db)
  batch.set(ref, { name: name, createdAt: Date.now() })
  addLog(batch, log)
  return { id: ref.id, saved: batch.commit() }
}

// Rename a list.
export function renameList(listId, name, log) {
  const batch = writeBatch(db)
  batch.update(doc(listsRef(), listId), { name: name })
  addLog(batch, log)
  return batch.commit()
}

// Delete a list AND its items (Firestore does not delete sub-folders by itself).
// No undo for whole lists in v1.
export async function deleteList(listId, log) {
  const items = await getDocs(itemsRef(listId))
  const batch = writeBatch(db)
  items.forEach((itemDoc) => batch.delete(itemDoc.ref))
  batch.delete(doc(listsRef(), listId))
  addLog(batch, log)
  return batch.commit()
}

// ---------- Items ----------

// Add one or more items at once (the "milk, eggs, beans" case).
// "+ index" keeps them in the order typed. addedBy = the name of the person adding them.
// UPDATED (12/15): optional log.
export function addItems(listId, texts, addedBy, log) {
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
  addLog(batch, log)
  return batch.commit()
}

// Tick or untick an item. Ticking saves who did it (doneBy); unticking clears it.
// UPDATED (12/15): optional log.
export function setItemDone(listId, itemId, done, doneBy, log) {
  const batch = writeBatch(db)
  batch.update(doc(itemsRef(listId), itemId), {
    done: done,
    doneBy: done ? doneBy : null,
  })
  addLog(batch, log)
  return batch.commit()
}

// Change an item's text (not logged: small edits would flood the log).
export function renameItem(listId, itemId, text) {
  return updateDoc(doc(itemsRef(listId), itemId), { text: text })
}

// Delete one item (old way, no log). Kept so the current App.jsx still works.
export function deleteItem(listId, itemId) {
  return deleteDoc(doc(itemsRef(listId), itemId))
}

// Delete several items by ID (old way, no log). Kept so the current App.jsx still works.
export function deleteItems(listId, itemIds) {
  const batch = writeBatch(db)
  itemIds.forEach((itemId) => batch.delete(doc(itemsRef(listId), itemId)))
  return batch.commit()
}

// NEW (12/15): delete one or more items AND log it, keeping a copy for Undo.
// Takes the whole item objects (not just IDs), so they can be put back exactly.
export function removeItems(listId, items, log) {
  const batch = writeBatch(db)
  items.forEach((item) => batch.delete(doc(itemsRef(listId), item.id)))
  addLog(batch, { ...log, undo: { listId: listId, items: items.map(itemForUndo) } })
  return batch.commit()
}

// NEW (12/15): undo a delete. Puts the items back with their ORIGINAL IDs and data,
// and marks the log entry "undone by …", all in one batch.
export function undoDelete(entry, undoneBy) {
  const batch = writeBatch(db)
  entry.undo.items.forEach((item) => {
    const { id, ...data } = item // split the ID from the rest of the fields
    batch.set(doc(itemsRef(entry.undo.listId), id), data)
  })
  batch.update(doc(activityRef(), entry.id), { undoneBy: undoneBy })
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

// Copy this device's lists (from localStorage) up to the cloud, once.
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