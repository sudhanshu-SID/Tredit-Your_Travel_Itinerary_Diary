// Only fixed fragments enter the query. Newest first also breaks vote ties.
export const voteCount = '(SELECT count(*)::int FROM helpful h WHERE h.pin=p.id AND h.traveller<>t.owner)'
export function discoveryOrder(sort) {
  return 'lower(trim(t.destination)), ' + (sort === 'newest' ? '' : voteCount+' DESC, ') + 'p.added DESC,p.id DESC'
}
