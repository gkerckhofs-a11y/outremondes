import QR from 'qrcode'
export function qrDrawing(url: string) {
  const grid = QR.create(url, { errorCorrectionLevel: 'M' }).modules
  const path: string[] = []
  for (let row = 0; row < grid.size; row++)
    for (let col = 0; col < grid.size; col++)
      if (grid.get(row, col)) path.push('M' + (col + 4) + ' ' + (row + 4) + 'h1v1h-1z')
  return { size: grid.size + 8, path: path.join('') }
}
