import type { Actor, Lesson, Stage } from '../domain/model'
import type { ActorArtwork, LandmarkArtwork, SettingArtwork } from '../domain/sceneArtwork'

type Artwork = {
  setting?: SettingArtwork
  actors?: ActorArtwork | Record<string, ActorArtwork>
  stages?: Record<string, ActorArtwork>
  marks?: LandmarkArtwork | Record<string, LandmarkArtwork>
}

const artwork: Record<string, Artwork> = {}
function illustrate(ids: readonly string[], art: Artwork) {
  for (const id of ids) artwork[id] = {...artwork[id], ...art}
}

illustrate(['ege-road-average-time-01'], {actors:'libraryBus'})
illustrate(['ege-road-average-time-02', 'ege-road-average-distance-05'], {actors:'minibus'})
illustrate(['ege-road-average-time-03', 'ege-road-average-distance-04', 'ege-road-time-gap-03',
  'ege-road-recover-delay-02', 'ege-road-equal-arrival-02'], {actors:'van'})
illustrate(['ege-road-average-distance-01', 'ege-road-average-distance-02', 'ege-road-delayed-catch-03',
  'ege-road-opposite-delay-04', 'ege-road-time-gap-04', 'ege-road-recover-delay-01', 'ege-road-equal-arrival-04'], {actors:'bus'})
illustrate(['ege-road-average-distance-03', 'ege-road-time-gap-02'], {actors:'suv'})
illustrate(['ege-road-delayed-catch-01'], {actors:{second:'scooter'}})
illustrate(['ege-road-opposite-delay-05'], {setting:'snow',actors:'snowmobile'})
illustrate(['ege-road-recover-delay-04'], {setting:'snow',actors:'snowGroomer'})
illustrate(['ege-road-recover-delay-05'], {actors:'bicycleRacer'})
illustrate(['road-gap-after-pass'], {actors:{van:'van',bus:'bus'},marks:{pass:'sign'}})
illustrate(['practice-route-road-transfer'], {actors:{bus:'bus',van:'van'}, marks:{hub:'station',shop:'warehouse'}})
illustrate(['practice-encounter-returning-courier'], {actors:{van:'van',courier:'motorcycle'}, marks:{start:'warehouse',finish:'warehouse'}})
illustrate(['exercise-cycle-duration'], {actors:{'actor-1':'motorcycle'}})
illustrate(['exercise-motorcycle-turn', 'exercise-motorcycle-stop', 'exercise-two-passes-1', 'exercise-two-passes-2'], {actors:{'actor-2':'motorcycle'}})
illustrate(['exercise-relative-lap'], {setting:'motorCircuit', actors:'motorcycle'})
illustrate(['exercise-two-passes-1','exercise-two-passes-2'], {setting:'motorCircuit'})
illustrate(['exercise-motorcycle-stop'], {setting:'sharedDestination'})
illustrate(['exercise-meeting-appointment'], {setting:'sharedDestination',actors:{'actor-2':'car'}})
illustrate(['road-repeated-inspection'], {setting:'seam',actors:'inspectionCart', marks:'signal'})
illustrate(['track-lap','exercise-race-finishes-1','exercise-race-finishes-2','ege-road-equal-arrival-05'], {actors:'raceCar'})
illustrate(['ege-ring-opposite-02','ege-ring-pursuit-05','ege-ring-observed-overtakes-04'], {setting:'ice',actors:'iceSkater'})
illustrate(['ege-ring-opposite-05','ege-ring-pursuit-02','ege-ring-observed-overtakes-01'], {actors:'rollerSkater'})
illustrate(['ring-finish-gap','ege-ring-pursuit-03','ege-ring-observed-overtakes-02'], {setting:'velodrome'})
illustrate(['ege-ring-pursuit-04'], {setting:'pondTrack'})
illustrate(['exercise-petrol-stations'], {setting:'motorCircuit',marks:'fuelStation'})
illustrate(['road-walking-gap','exercise-walking-gap'], {actors:'walker'})
illustrate(['practice-encounter-ridge'], {setting:'hillside',actors:'hiker',marks:{origin:'camp'}})
illustrate(['road-saddle-descent'], {setting:'hillside',actors:'hiker',marks:{shelter:'house'}})
illustrate(['exercise-hillside-1','exercise-hillside-2'], {setting:'hillside',actors:'hiker'})
illustrate(['practice-encounter-lighthouse'], {setting:'trail',actors:'walker',marks:{origin:'pier',turn:'lighthouse'}})
illustrate(['practice-encounter-lookout-stop'], {setting:'trail',actors:'walker',marks:{origin:'station',turn:'lookout'}})
illustrate(['exercise-walk-to-woods-1','exercise-walk-to-woods-2',
  'exercise-walk-to-woods-3'], {setting:'trail',actors:'walker'})
illustrate(['road-second-checkpoint'], {marks:{camp:'camp'}})
illustrate(['road-courier-rider-duration'], {marks:{station:'station', mill:'mill'}})
illustrate(['road-training-two-meetings'], {marks:{quay:'pier'}})
illustrate(['exercise-grasshopper'], {setting:'trail',actors:'grasshopper'})
illustrate(['exercise-snail'], {setting:'tree',actors:'snail'})

illustrate(['lake-crossing','lake-return-stop','exercise-river-time-current','exercise-river-time-boat-1',
  'exercise-river-time-boat-2','exercise-ship-still-water-1'], {actors:'rowboat'})
illustrate(['lake-paddling-distance'], {actors:'kayak', marks:{buoy:'buoy'}})
illustrate(['river-turn'], {marks:{a:'pier'}})
illustrate(['river-pier-return'], {marks:{island:'island'}})
illustrate(['river-current-from-return'], {marks:{home:'pier',mill:'mill'}})
illustrate(['river-boat-from-raft'], {marks:{mill:'ferry'}})
illustrate(['practice-route-river-first','practice-route-river-second'], {marks:{port:'lighthouse'}})
illustrate(['practice-route-barge-return'], {marks:{island:'island',far:'mill'}})
illustrate(['exercise-barge-return-1','exercise-barge-return-2'], {actors:'barge'})
illustrate(['fipi-mr2026-profile-10.8'], {actors:{boat:'yacht'}})
illustrate(['exercise-yacht-raft'], {actors:{'actor-1':'yacht'}})
illustrate(['fipi-mr2026-basic-20.1'], {setting:'sea',actors:'yacht',stages:{'leg-2':'airplane','traveller-arrives':'airplane'}})
illustrate(['exercise-sea-flight'], {setting:'sea',actors:'yacht',stages:{'actor-1-stage-2':'airplane'}})
illustrate(['ege-river-leg-times-04','ege-river-time-difference-04'], {actors:'barge'})
illustrate(['ege-river-time-difference-01'], {actors:'pontoon'})
illustrate(['ege-river-return-dwell-01'], {marks:{downstream:'island'}})
illustrate(['ege-river-return-dwell-03'], {marks:{downstream:'house'}})
illustrate(['ege-river-return-dwell-04'], {marks:{downstream:'camp'}})
illustrate(['ege-river-return-dwell-05'], {actors:'passengerShip', marks:{downstream:'lighthouse'}})
illustrate(['ege-river-raft-return-01'], {actors:{raft:'driftFloat'}})
illustrate(['ege-river-raft-return-02','ege-river-raft-return-04'], {actors:{raft:'driftBuoy'}})
illustrate(['ege-river-raft-return-03'], {actors:{raft:'driftBeacon'}})
illustrate(['ege-river-raft-return-05'], {actors:{raft:'taggedFloat'}})
illustrate(['sea-cargo-overtaking','exercise-freighters'], {setting:'sea',actors:'cargoShip'})
illustrate(['exercise-ships-arrive-first-1','exercise-ships-arrive-first-2','exercise-ships-arrive-second-1',
  'exercise-ships-arrive-second-2','exercise-ship-current-1','exercise-ship-current-3','exercise-ship-current-2',
  'exercise-ship-still-water-2','exercise-voyage-distance'], {actors:'passengerShip'})

illustrate(['train-pole-slowdown','exercise-train-pole'], {marks:'pole'})
illustrate(['ege-rail-passage-01'], {marks:'signal'})
illustrate(['ege-rail-passage-02','ege-rail-two-crossings-01'], {marks:'viaduct'})
illustrate(['ege-rail-passage-03','ege-rail-two-crossings-04'], {marks:'gallery'})
illustrate(['ege-rail-passage-04','ege-rail-two-crossings-05'], {marks:'platform'})
illustrate(['ege-rail-passage-05','ege-rail-two-crossings-02'], {marks:'tunnel'})
illustrate(['ege-rail-two-crossings-03'], {marks:'measurementZone'})
illustrate(['exercise-train-wood'], {marks:'woods'})
illustrate(['ege-rail-train-crossing-02'], {actors:{first:'expressTrain',second:'mailTrain'}})
illustrate(['ege-rail-train-crossing-03','ege-rail-train-crossing-05'], {actors:{second:'freightTrain'}})
illustrate(['ege-rail-train-crossing-04'], {actors:{first:'containerTrain',second:'freightTrain'}})
illustrate(['practice-route-rail-freight'], {actors:{slow:'freightTrain',fast:'expressTrain'}})
illustrate(['exercise-train-times'], {actors:{'actor-1':'freightTrain','actor-2':'expressTrain'}})

illustrate(['ege-work-rate-compare-01','work-unknown-print-run','exercise-printer-paper'], {setting:'printing',actors:'printer'})
illustrate(['ege-work-rate-compare-02'], {setting:'warehouse',actors:'packingLine'})
illustrate(['ege-work-rate-compare-04'], {setting:'laboratory',actors:'testBench'})
illustrate(['ege-work-solo-to-together-01','exercise-garden-bed','fipi-mr2025-profile-10.1'], {setting:'garden',actors:'gardener'})
illustrate(['ege-work-solo-to-together-02','ege-work-together-difference-02','ege-work-together-difference-05',
  'ege-work-stagger-05','ege-work-pairs-01','ege-work-pairs-03','work-simultaneous-swap'], {setting:'exhibit'})
illustrate(['ege-work-solo-to-together-03','ege-work-stagger-01','ege-tank-fill-drain-02','practice-flow-greenhouse-lines'], {setting:'greenhouse'})
illustrate(['ege-work-solo-to-together-04','work-transfer-between-teams'], {setting:'printing'})
illustrate(['ege-work-solo-to-together-05','ege-work-stagger-03','ege-work-rate-compare-03','ege-work-pairs-02'], {setting:'archive'})
illustrate(['ege-work-together-difference-01','ege-work-together-difference-03','ege-work-pairs-04'], {setting:'warehouse'})
illustrate(['ege-work-together-difference-04'], {setting:'fence'})
illustrate(['ege-work-stagger-04'], {setting:'laboratory'})
illustrate(['exercise-worker-pair-times-1','exercise-worker-pair-times-2'], {setting:'paint'})
illustrate(['exercise-test-questions','exercise-gosha-problems'], {setting:'study',actors:'student'})
illustrate(['exercise-tiling'], {setting:'tiling'})
illustrate(['exercise-bear-cookies'], {setting:'bakery',actors:{'actor-1':'bear','actor-2':'studentJam'},stages:{'actor-1-stage-2':'bearJam','actor-2-stage-1':'studentCookies'}})
illustrate(['work-simultaneous-swap'], {actors:{cards:'cardWork',ribbon:'ribbonWork'}, stages:{
  'cards-switch':'cardWorkSecond','cards-end':'cardWorkSecond','ribbon-switch':'ribbonWorkSecond','ribbon-end':'ribbonWorkSecond',
}})
illustrate(['work-transfer-between-teams'], {actors:{first:'firstTeam',second:'secondTeam'}, stages:{
  'first-switch':'gainingTeam', 'first-end':'gainingTeam', 'second-switch':'losingTeam', 'second-end':'losingTeam',
}})
illustrate(['exercise-team-transfer'], {actors:{'actor-1':'firstTeam','actor-2':'secondTeam'}, stages:{
  'actor-1-stage-2':'gainingTeam','actor-2-stage-2':'losingTeam',
}})
illustrate(['exercise-apprentice'], {setting:'lathe'})
illustrate(['ege-work-solo-to-together-01'], {setting:'leafCleanup'})
illustrate(['ege-work-solo-to-together-03'], {setting:'greenhouseInspection'})
illustrate(['ege-work-solo-to-together-05'], {setting:'scanning'})
illustrate(['ege-work-stagger-03'], {setting:'photography'})
illustrate(['ege-work-together-difference-03'], {setting:'storeInspection'})
illustrate(['ege-work-pairs-03'], {setting:'standAssembly'})
illustrate(['tank-compared-inlets','ege-tank-fill-drain-03','exercise-pool-second-pipe','exercise-pump-pair-times-1',
  'exercise-pump-pair-times-2','exercise-garden-pumps'], {setting:'pool'})
illustrate(['practice-flow-rock-pool'], {setting:'pond'})
illustrate(['practice-flow-aquarium-tests'], {setting:'aquarium'})
illustrate(['practice-flow-matching-cisterns','practice-flow-orchard-pumps','practice-flow-cistern-time-gap',
  'exercise-tank-filters'], {setting:'cistern'})
illustrate(['practice-flow-calibrated-pumps'], {setting:'barrel'})
const pumps = ['practice-flow-orchard-pumps','practice-flow-rock-pool','practice-flow-calibrated-pumps','exercise-pump-solo-times-1',
  'exercise-pump-solo-times-2','exercise-pump-pair-times-1','exercise-pump-pair-times-2','exercise-garden-pumps']
illustrate(pumps, {actors:'pump'})
illustrate(['exercise-tank-filters'], {actors:'filter'})

function artworkFor<T extends string>(specification:T | Record<string,T> | undefined, id:string): T | undefined {
  return typeof specification === 'string' ? specification : specification?.[id]
}

export function illustrateCatalogLesson(lesson: Lesson): Lesson {
  const art = artwork[lesson.id]
  if (!art) return lesson
  const actors = lesson.scene.actors.map((actor): Actor => {
    const figure = artworkFor(art.actors,actor.id)
    const stages = art.stages ? actor.stages.map((stage): Stage => {
      const artwork = art.stages?.[stage.id]
      return artwork ? {...stage,artwork} : stage
    }) : actor.stages
    return {...actor, ...(figure && {artwork:figure}), stages}
  })
  const landmarks = art.marks ? lesson.scene.landmarks.map(mark => {
    const figure = artworkFor(art.marks,mark.id)
    return figure ? {...mark,artwork:figure} : mark
  }) : lesson.scene.landmarks
  return {...lesson, scene:{...lesson.scene, ...(art.setting && {artwork:art.setting}), actors, landmarks}}
}
