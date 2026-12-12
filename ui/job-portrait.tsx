import { fencingJobArtwork, skillArtwork, uniformologyForJob } from '../lib/editorial-art'
import portraits from '../data/portraits-metiers.json'
export function JobPortrait({
  id,
  small = false,
  priority = false,
}: {
  id: string
  small?: boolean
  priority?: boolean
}) {
  const record = portraits[id as keyof typeof portraits]
  const plate = uniformologyForJob(id)[0]
  const skill = skillArtwork(id)
  const scene = plate ?? fencingJobArtwork[id] ?? skill
  if (scene) {
    const contained = scene.fit==='contain'
    const cls = (plate ? (small?'job-thumbnail':'job-portrait') : (small?'skill-thumbnail':'job-portrait skill-picture'))+(contained?' editorial-image-contain':'')
    return <img className={cls}
      src={small?scene.thumb??scene.src:scene.src} alt={small?'':scene.alt}
      width={contained?(small?scene.thumbWidth??scene.width:scene.width):small?360:720}
      height={contained?(small?scene.thumbHeight??scene.height:scene.height):small?240:480}
      loading={priority?'eager':'lazy'} decoding="async" />
  }
  if (!record) return null
  return (
    <img
      className={small ? 'job-thumbnail' : 'job-portrait'}
      src={'/art/metiers/' + record.file + (small ? '-petit' : '') + '.webp'}
      width={record.width}
      height={record.height}
      alt={small ? '' : record.alt}
      loading={priority ? 'eager' : 'lazy'}
      decoding="async"
    />
  )
}
