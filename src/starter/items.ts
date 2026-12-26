import { Item, Kit, newItem, newKit } from '../engine/items';
import { ICON_NAMES } from './icons';

const pic = (n: string) => Math.max(0, ICON_NAMES.indexOf(n));
/** What a new project starts with. Everything can be changed or removed in the editor. */
export const starterItems = (): Item[] => [
  newItem(1, 'Potion', { icon: pic('Red potion'), price: 7, about: 'Tastes of cherries and regret.', hp: 20 }),
  newItem(2, 'Ether', { icon: pic('Blue potion'), price: 12, about: 'Cold, blue and good for the mind.', mp: 10 }),
  newItem(3, 'Bread', { icon: pic('Bread'), price: 3, about: 'Yesterday’s loaf. Still bread.', hp: 8 }),
  newItem(4, 'Short sword', { icon: pic('Sword'), price: 30, about: 'Light, plain and sharp enough.', kind: 'gear', slot: 'weapon', adds: { attack: 5 } }),
  newItem(5, 'Hand axe', { icon: pic('Axe'), price: 42, about: 'Hits hard and swings slowly.', kind: 'gear', slot: 'weapon', adds: { attack: 8, speed: -2 } }),
  newItem(6, 'Wooden shield', { icon: pic('Shield'), price: 18, about: 'The paint is newer than the wood.', kind: 'gear', slot: 'shield', adds: { defense: 3 } }),
  newItem(7, 'Red cap', { icon: pic('Cap'), price: 12, about: 'Keeps the sun off.', kind: 'gear', slot: 'head', adds: { defense: 1, speed: 1 } }),
  newItem(8, 'Green shirt', { icon: pic('Shirt'), price: 12, about: 'Clean, mostly.', kind: 'gear', slot: 'body', adds: { defense: 2 } }),
  newItem(9, 'Lucky ring', { icon: pic('Ring'), price: 25, about: 'Warm to the touch.', kind: 'gear', slot: 'extra', adds: { hp: 5, mp: 5 } }),
  newItem(11, 'Smelling salts', { icon: pic('Herb'), price: 20, about: 'Nobody sleeps through this.', hp: 12, raises: true }),
  newItem(12, 'Oak staff', { icon: pic('Staff'), price: 24, about: 'Good for walking, pointing and bonking.', kind: 'gear', slot: 'weapon', adds: { attack: 2, mp: 5 } }),
  newItem(13, 'Antidote', { icon: pic('Green potion'), price: 8, about: 'Bitter, green and just in time.', cures: [1] }),
  newItem(14, 'Strong tea', { icon: pic('Cup'), price: 22, about: 'There is little it cannot fix.', cures: [1, 2, 3, 4, 5] }),
  newItem(15, 'Snake charm', { icon: pic('Amulet'), price: 60, about: 'It hisses when nobody is looking.', kind: 'gear', slot: 'extra', cures: [1] }),
];
export const starterKit = (): Kit => ({ ...newKit(), has: [[1, 3], [3, 2], [5, 1], [7, 1], [6, 1]], wears: [4, 8] });
