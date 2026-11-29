import type { Lesson } from './model'

export const actorArtwork = [
  'bicycleRacer', 'van', 'minibus', 'bus', 'suv', 'libraryBus', 'scooter', 'snowmobile', 'snowGroomer', 'motorcycle', 'raceCar', 'inspectionCart',
  'walker', 'hiker', 'iceSkater', 'rollerSkater', 'kayak', 'rowboat', 'barge', 'pontoon', 'driftFloat', 'driftBuoy', 'driftBeacon', 'taggedFloat', 'yacht', 'airplane', 'cargoShip', 'passengerShip',
  'freightTrain', 'containerTrain', 'expressTrain', 'mailTrain', 'grasshopper', 'snail',
  'printer', 'packingLine', 'testBench', 'pump', 'filter', 'bear', 'bearJam', 'student', 'studentJam', 'studentCookies', 'cardWork', 'ribbonWork', 'gardener',
] as const
export type ActorArtwork = typeof actorArtwork[number]

export const landmarkArtwork = [
  'pier', 'station', 'sign', 'pole', 'signal', 'camp', 'island', 'buoy', 'mill', 'ferry', 'lighthouse', 'house', 'warehouse', 'fuelStation', 'woods',
  'viaduct', 'tunnel', 'gallery', 'platform', 'measurementZone',
] as const
export type LandmarkArtwork = typeof landmarkArtwork[number]

export const settingArtwork = ['snow', 'sea', 'trail', 'hillside', 'tree', 'ice', 'velodrome', 'motorCircuit', 'pondTrack',
  'pool', 'pond', 'aquarium', 'greenhouse', 'cistern', 'canister', 'garden', 'study', 'bakery', 'paint', 'printing',
  'archive', 'scanning', 'photography', 'leafCleanup', 'greenhouseInspection', 'storeInspection', 'standAssembly', 'laboratory', 'warehouse', 'exhibit', 'tiling', 'fence'] as const
export type SettingArtwork = typeof settingArtwork[number]

/** Catalogue verification concerns the authored model and problem statement. */
export function withoutSceneArtwork(lesson: Lesson): Lesson {
  const {artwork: _setting, actors, landmarks, ...scene} = lesson.scene
  return {...lesson, scene:{...scene,
    actors: actors.map(({artwork: _art, stages, ...actor}) => ({...actor, stages: stages.map(({artwork: _stage, ...stage}) => stage)})),
    landmarks: landmarks.map(({artwork: _art, ...mark}) => mark),
  }}
}
