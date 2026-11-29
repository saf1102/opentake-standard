import type { EditProject, ExportSettings } from '../../src/types/editor.ts';

/** Output size only; never mutate authored timelines or the preview preference. */
export function exportResolution(canvas: Pick<EditProject['settings'], 'width' | 'height'>, resolution: ExportSettings['resolution']) {
  if (!Number.isSafeInteger(canvas.width)||!Number.isSafeInteger(canvas.height)||canvas.width<1||canvas.height<1) throw Error('导出画面尺寸无效');
  if (!resolution || resolution === 'original') return {...canvas,width:Math.ceil(canvas.width/2)*2,height:Math.ceil(canvas.height/2)*2};
  const shortEdge = resolution === '4k' ? 2160 : resolution === '1080p' ? 1080 : 720;
  const scale = Math.min(1, shortEdge / Math.min(canvas.width, canvas.height));
  const even = (n: number) => Math.max(2, Math.round(n * scale / 2) * 2);
  return {width: even(canvas.width), height: even(canvas.height)};
}

/** Pad the right/bottom edge of source-sized video; never stretch odd dimensions. */
export function exportVideoFilter(canvas:Pick<EditProject['settings'],'width'|'height'>,resolution:ExportSettings['resolution']) {
  const size=exportResolution(canvas,resolution);
  return !resolution||resolution==='original'
    ? `pad=${size.width}:${size.height}:0:0:color=black`
    : `scale=${size.width}:${size.height}:flags=lanczos`;
}

/**
 * Imported card shells are authored in project pixels. Scale them to the output canvas
 * BEFORE director materialization: B-roll embed windows are measured from these shells
 * (11-23: a 720p export measured a 4K shell on a 720p canvas and blew the window up 3x).
 */
export function scaleImportedShells(project: EditProject, authoredWidth: number) {
  const ratio = project.settings.width / authoredWidth;
  if (ratio === 1) return;
  for (const track of project.timeline.tracks) track.clips = track.clips.map((clip) => {
    const enhanced = clip.params.enhancedCode as {imported?: boolean; width?: number; height?: number} | undefined;
    if (!enhanced?.imported || typeof enhanced.width !== 'number' || typeof enhanced.height !== 'number') return clip;
    return {...clip, params: {...clip.params, enhancedCode: {...enhanced, width: enhanced.width * ratio, height: enhanced.height * ratio}}};
  });
}

/** Apply authored pixel dimensions after director materialization, on the export copy only. */
export function scaleExportMasks(project: EditProject, authoredWidth: number, shells = true) {
  const ratio = project.settings.width / authoredWidth;
  if (ratio === 1) return;
  for (const track of project.timeline.tracks) for (const clip of track.clips) {
    const enhanced = clip.params.enhancedCode as {imported?: boolean; width?: number; height?: number} | undefined;
    // Imported shells are authored in project pixels. The iframe still uses its
    // original composition size and fits itself into this scaled output shell.
    if (shells && enhanced?.imported && typeof enhanced.width === 'number' && typeof enhanced.height === 'number') {
      clip.params = {...clip.params, enhancedCode: {...enhanced, width: enhanced.width * ratio, height: enhanced.height * ratio}};
    }
    const mask = clip.params.visualMask;
    if (!mask || typeof mask !== 'object' || Array.isArray(mask)) continue;
    const values = mask as Record<string, unknown>;
    clip.params = {...clip.params, visualMask: {...values,
      ...(typeof values.borderWidth === 'number' ? {borderWidth: values.borderWidth * ratio} : {}),
      ...(typeof values.cornerRadius === 'number' ? {cornerRadius: values.cornerRadius * ratio} : {}),
    }};
  }
}
