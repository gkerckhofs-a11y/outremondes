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
