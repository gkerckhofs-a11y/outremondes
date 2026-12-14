export function houseLabel(name: string) {
  return /^maison\s/i.test(name) ? name : 'Maison ' + name
}

export function armsPath(holder: string, image: string | null, ducal: boolean) {
  if (ducal) return '/art/' + encodeURIComponent(holder) + '.png'
  return image ? '/media/' + encodeURIComponent(image) : undefined
}
