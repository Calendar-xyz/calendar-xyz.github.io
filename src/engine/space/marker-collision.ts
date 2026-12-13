// Two point features can share the exact same coordinate (a country's king and
// its prime minister are both mapped to the capital). With `style.dedupeMarkers`
// a layer collapses them on purpose; without it, one marker would simply draw
// on top of the other and only the top one stays clickable. Give each marker a
// small deterministic offset around the point instead.
//
// ~0.09° is about 10 km: invisible at country zoom, enough to separate the
// markers (and their click targets) once the user zooms in.
export interface MarkerOffset {
  lng: number;
  lat: number;
}

const RADIUS_DEGREES = 0.09;

export function markerOffsets(total: number): MarkerOffset[] {
  if (total <= 1) return [{ lng: 0, lat: 0 }];
  const offsets: MarkerOffset[] = [];
  for (let index = 0; index < total; index++) {
    // Start at 45° so a pair splits diagonally instead of horizontally, which
    // keeps both markers clear of the badge/photo of the other.
    const angle = (2 * Math.PI * index) / total + Math.PI / 4;
    offsets.push({ lng: Math.cos(angle) * RADIUS_DEGREES, lat: Math.sin(angle) * RADIUS_DEGREES });
  }
  return offsets;
}
