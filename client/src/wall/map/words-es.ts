/**
 * The demo house's English names, said in Spanish on the wall (2026-12-18). Only a name that is still the demo's
 * own English one is changed: a family that names its rooms or its scenes keeps its own words. The server keeps
 * the English names (its tests and the Home Assistant fixtures read them); this is the wall's way of saying them.
 */
const ROOM_ES: Readonly<Record<string, string>> = {
  Kitchen: 'Cocina', 'Living Room': 'Living', 'Dining Room': 'Comedor', Entry: 'Entrada', Study: 'Escritorio',
  Pantry: 'Despensa', 'Guest Bath': 'Baño de visitas', 'Front Porch': 'Galería', Garage: 'Garage', Stairs: 'Escalera',
  'Upstairs Hall': 'Pasillo', 'Primary Bedroom': 'Dormitorio', 'Primary Bath': 'Baño principal',
  'Kids Room 1': 'Cuarto 1', 'Kids Room 2': 'Cuarto 2', 'Family Bath': 'Baño', Laundry: 'Lavadero', Playroom: 'Juegos',
  Downstairs: 'Planta baja', Upstairs: 'Planta alta', Outside: 'Afuera',
};

const SCENE_ES: Readonly<Record<string, string>> = {
  'Movie Time': 'Hora de peli', 'Goodnight House': 'Buenas noches', 'Morning Sunshine': 'Buen día',
};

/** A room's name as the wall says it. */
export function roomWord(label: string): string {
  return ROOM_ES[label] ?? label;
}

/** A scene's (a spell's) name as the wall says it. */
export function sceneWord(name: string): string {
  return SCENE_ES[name] ?? name;
}
