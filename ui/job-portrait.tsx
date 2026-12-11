import { skillArtwork } from '../lib/editorial-art'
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
  const skill = skillArtwork(id)
  if (skill) return <img className={small ? 'skill-thumbnail' : 'job-portrait skill-picture'}
    src={small ? skill.thumb ?? skill.src : skill.src} alt={small ? '' : skill.alt}
    width={small?360:720} height={small?240:480}
    loading={priority?'eager':'lazy'} decoding="async" />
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
