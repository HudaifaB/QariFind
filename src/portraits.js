import credits from '../mobile/assets/reciters/credits.json';

// Load every group together on the first search. The requested files reveal no
// detected identity, and the larger photo assets stay out of the initial page.
export async function loadPortraits() {
  const groups = await Promise.all([
    import('./portrait-group-other.js'),
    import('./portrait-group-short.js'),
    import('./portrait-group-long.js')
  ]);
  return {credits, files:Object.assign({}, ...groups.map(group=>group.default))};
}
