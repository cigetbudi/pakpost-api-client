export const ENVIRONMENT_VISIBLE_ROWS=5;
export const ENVIRONMENT_ROW_HEIGHT=36;

export function filterEnvironmentOptions(options,query='') {
  const term=String(query).trim().toLowerCase();
  return term?options.filter(option=>String(option.label).toLowerCase().includes(term)):options;
}

export function environmentMenuPosition(rect,viewportWidth,viewportHeight,count) {
  const margin=8,gap=5,chrome=50;
  const desired=chrome+Math.max(1,Math.min(ENVIRONMENT_VISIBLE_ROWS,count))*ENVIRONMENT_ROW_HEIGHT;
  const below=Math.max(0,viewportHeight-rect.bottom-gap-margin);
  const above=Math.max(0,rect.top-gap-margin);
  const upward=below<desired&&above>below;
  const available=upward?above:below;
  const height=Math.min(desired,available);
  const width=Math.min(Math.max(rect.width,230),Math.max(0,viewportWidth-2*margin));
  return {left:Math.max(margin,Math.min(rect.left,viewportWidth-width-margin)),
    top:upward?Math.max(margin,rect.top-gap-height):rect.bottom+gap,width,
    listHeight:Math.max(0,height-chrome)};
}
