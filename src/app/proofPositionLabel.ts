import { tr } from '../i18n/messages'

export function proofPositionLabel({unit, coordinateOrigin}: {unit:string; coordinateOrigin?:string}) {
  return coordinateOrigin
    ? tr('Координата x от «{{0}}», {{1}}', 'Position x from “{{0}}”, {{1}}', coordinateOrigin, unit)
    : tr('Координата x на сцене, {{0}}', 'Scene position x, {{0}}', unit)
}
