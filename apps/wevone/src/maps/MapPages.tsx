import { VillageMap } from './VillageMap'

export function MapPage() {
  return (
    <div className="inner-page">
      <VillageMap />
    </div>
  )
}

export function MapEditorPage() {
  return (
    <div className="inner-page">
      <VillageMap mode="editor" />
    </div>
  )
}
