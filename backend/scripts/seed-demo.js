import 'dotenv/config'
import { createHash } from 'node:crypto'
import { db, transaction } from '../src/db/index.js'
import { snapshot } from '../src/db/diaries.js'
import { pinFields } from '../src/diary-fields.js'
import { uploadPhoto, removePhoto } from '../src/photos.js'
import { destinations } from '../../frontend/src/store/destinations.js'

// Stable IDs make repeat runs safe and keep the fixtures separate from real diaries.
function demoId(key) {
  const hash = createHash('sha256').update(`tredit-demo-v1:${key}`).digest('hex')
  return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-4${hash.slice(13, 16)}-8${hash.slice(17, 20)}-${hash.slice(20, 32)}`
}

const people = ['Ananya Rao', 'Kabir Mehta', 'Meera Nair', 'Arjun Das', 'Isha Verma', 'Rohan Singh']
const contributor = index => `tredit-demo-${index + 1}`
const dateAt = (offset, hour = 9) => {
  const date = new Date()
  date.setUTCDate(date.getUTCDate() + offset)
  date.setUTCHours(hour, 0, 0, 0)
  return date.toISOString()
}

// Fictional travel notes, using places that appear in the existing destination catalog.
const journeys = [
  { destination: 'Goa', title: 'A slow weekend by the coast', days: 3, categories: ['water', 'local-economy', 'wildlife', 'local-economy', 'waste'], stops: [
    [1, 'transport', 'Arriving by train', 'Madgaon', 'A relaxed start with time to settle in.', 'Carry a refillable bottle for the journey.'],
    [1, 'stay', 'A small guesthouse', 'South Goa', 'Unpacked and took a walk around the neighbourhood.', 'Look for locally owned accommodation.'],
    [2, 'spot', 'Morning at Palolem', 'Palolem Beach', 'Watched the light change over the shore.', 'Leave shells and wildlife undisturbed.', 15.0097, 74.0232],
    [2, 'food', 'Lunch at a neighbourhood cafe', 'Canacona', 'Had a leisurely meal and wrote down a few memories.', 'Ask about seasonal local dishes.'],
    [3, 'note', 'One last walk', 'Palolem', 'Packed early and spent the remaining morning near the water.', 'Take any litter you generate with you.'],
  ] },
  { destination: 'Jaipur', title: 'Three days of pink streets and heritage', days: 3, categories: ['culture', 'local-economy', 'transport', 'culture', 'local-economy'], stops: [
    [1, 'spot', 'First glimpse of the old city', 'Hawa Mahal', 'Spent the morning admiring the architecture from the street.', 'Respect residents and ask before photographing people.', 26.9239, 75.8267],
    [1, 'food', 'A relaxed thali lunch', 'Old Jaipur', 'Took a break from exploring to try a thali.', 'Choose small local eateries when possible.'],
    [2, 'transport', 'A shared ride to the fort', 'Amer', 'Planned the morning around a shared ride.', 'Consider shared transport to reduce individual journeys.'],
    [2, 'spot', 'Exploring Amer Fort', 'Amer Fort', 'Walked through the courtyards and paused to sketch a few details.', 'Follow marked paths and avoid touching historic surfaces.', 26.9855, 75.8513],
    [3, 'stay', 'A courtyard homestay', 'Jaipur', 'Ended the trip with tea and conversation.', 'Support hosts who employ people from the local community.'],
  ] },
  { destination: 'Kerala', title: 'Backwaters, tea and quiet mornings', days: 4, categories: ['stays', 'waste', 'culture', 'waste', 'culture'], stops: [
    [1, 'stay', 'Checking into a homestay', 'Alappuzha', 'Set aside the afternoon to rest and explore nearby lanes.', 'Ask your hosts about their water-saving practices.'],
    [2, 'spot', 'A morning beside the backwaters', 'Alappuzha', 'Enjoyed a peaceful view across the water.', 'Avoid leaving plastic waste near waterways.', 9.4981, 76.3388],
    [2, 'food', 'A home-cooked lunch', 'Alappuzha', 'Shared a meal with the hosts and listened to their stories.', 'Ask before sharing photos of hosts or their home.'],
    [3, 'transport', 'Heading toward the hills', 'Munnar', 'Packed light and allowed extra time for the journey.', 'Pack reusable snacks containers.'],
    [4, 'spot', 'Tea-covered hills', 'Munnar', 'Spent the morning looking out across the green landscape.', 'Stay on permitted paths and respect private plantations.', 10.0889, 77.0595],
  ] },
  { destination: 'Manali', title: 'Mountain walks and warm chai', days: 3, categories: ['transport', 'stays', 'culture', 'waste', 'waste'], stops: [
    [1, 'transport', 'Arriving in the valley', 'Manali', 'Kept the first day easy after the journey.', 'Use shared travel options where practical.'],
    [1, 'stay', 'Settling into a guesthouse', 'Old Manali', 'Left the afternoon free for wandering.', 'Bring warm layers and avoid unnecessary heater use.'],
    [2, 'spot', 'A walk through the cedar trees', 'Hadimba Temple area', 'Enjoyed the forest atmosphere and a quiet morning.', 'Follow local guidance at religious sites.', 32.2462, 77.1803],
    [2, 'food', 'Tea and a warm meal', 'Old Manali', 'Stopped to warm up and write in the diary.', 'Use washable cups and cutlery.'],
    [3, 'note', 'A slower final morning', 'Manali', 'Reviewed photos and packed for the journey home.', 'Avoid leaving rubbish on mountain trails.'],
  ] },
  { destination: 'Rishikesh', title: 'A gentle riverside escape', days: 2, categories: ['culture', 'water', 'stays', 'culture'], stops: [
    [1, 'spot', 'Morning by the Ganga', 'Rishikesh', 'Sat by the river and made a few sketches.', 'Respect local customs and keep the river clean.', 30.0869, 78.2676],
    [1, 'food', 'A simple cafe lunch', 'Tapovan', 'Found time for a meal and a journal entry.', 'Carry a reusable bottle instead of buying single-use plastic.'],
    [2, 'stay', 'An early start at the guesthouse', 'Tapovan', 'Enjoyed a calm morning before checking out.', 'Switch off lights and fans when leaving.'],
    [2, 'note', 'A quiet goodbye', 'Rishikesh', 'Walked along the river before heading home.', 'Ask permission before photographing ceremonies.'],
  ] },
  { destination: 'Ladakh', title: 'High-altitude landscapes at an easy pace', days: 4, categories: ['water', 'culture', 'local-economy', 'waste', 'wildlife'], stops: [
    [1, 'stay', 'Rest day in Leh', 'Leh', 'Kept the first day flexible to rest.', 'Conserve water and follow local guidance.'],
    [2, 'spot', 'Old town lanes', 'Leh', 'Walked slowly through the old neighbourhood.', 'Respect private courtyards and ask about photography.', 34.1642, 77.5848],
    [2, 'food', 'Local food for lunch', 'Leh', 'Tried a warm meal and took a break.', 'Support small locally owned restaurants.'],
    [3, 'transport', 'A shared day outing', 'Leh', 'Left plenty of room in the schedule for breaks.', 'Keep waste with you until you find a proper disposal point.'],
    [4, 'note', 'Packing up the memories', 'Leh', 'Sorted photos and wrote a final diary entry.', 'Respect fragile landscapes and leave natural objects where they are.'],
  ] },
]

function entry(stop, tipCategory) {
  const [, type, title, locationName, note, ethicalNote, lat, lng] = stop
  return pinFields({ type, title, locationName, note, ethicalNote, tipCategory, lat, lng, locationSource: lat == null ? undefined : 'map', shareDirections: lat != null })
}

async function addTrip(client, { key, owner, journey, title, status, published = false, offset, day = journey.days, source, plan = false, sourceAuthor, photoTargets }) {
  const id = demoId(key)
  const start = dateAt(offset)
  const inserted = await client.query(`INSERT INTO trips(id,owner,title,destination,status,published,source,day,started,finished,planned_start,planned_days)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) ON CONFLICT(id) DO NOTHING RETURNING id`,
  [id, owner, `Demo · ${title || journey.title}`, journey.destination, status, published, source || null,
    status === 'draft' ? 1 : day, status === 'draft' ? dateAt(0) : start,
    status === 'archived' ? dateAt(offset + day - 1, 18) : null, plan ? start.slice(0, 10) : null, plan ? journey.days : null])
  const coverIndex = journey.stops.findIndex(stop => stop[1] === 'spot' && stop[0] <= day)
  if (status !== 'draft' && coverIndex >= 0) {
    const pinId = demoId(`${key}:pin:${coverIndex}`)
    const { rowCount } = await client.query("SELECT 1 FROM pins WHERE id=$1 AND NOT (entry ? 'photoId')", [pinId])
    if (rowCount || inserted.rowCount) photoTargets.push({ pinId, destination: journey.destination })
  }
  // Categorize earlier fixtures only when their original advice is intact.
  if (!inserted.rowCount) {
    for (const [index, stop] of journey.stops.entries()) {
      const details = entry(stop, journey.categories[index])
      const values = [demoId(`${key}:pin:${index}`), details.tipCategory, details.ethicalNote]
      await client.query("UPDATE pins SET entry=entry || jsonb_build_object('tipCategory',$2::text) WHERE id=$1 AND NOT (entry ? 'tipCategory') AND entry->>'ethicalNote'=$3", values)
      await client.query("UPDATE pins SET entry=entry || jsonb_build_object('observedOn',to_char(added,'YYYY-MM-DD')) WHERE id=$1 AND NOT (entry ? 'observedOn') AND entry->>'ethicalNote'=$2", [values[0], details.ethicalNote])
      values[0] = demoId(`${key}:stop:${index}`)
      await client.query("UPDATE planned_stops SET entry=entry || jsonb_build_object('tipCategory',$2::text) WHERE id=$1 AND NOT (entry ? 'tipCategory') AND entry->>'ethicalNote'=$3", values)
    }
    return id
  }
  const positions = new Map()
  for (const [index, stop] of journey.stops.entries()) {
    const stopDay = stop[0]
    const position = (positions.get(stopDay) || 0) + 1
    positions.set(stopDay, position)
    const details = entry(stop, journey.categories[index])
    const stopId = demoId(`${key}:stop:${index}`)
    const visited = status !== 'draft' && stopDay <= day && index !== 1
    if (plan) {
      const { type, title, locationName, note, ethicalNote, tipCategory } = details
      const planned = { type, title, locationName, note, ethicalNote, tipCategory, ...(sourceAuthor ? { sourceAuthor } : {}) }
      await client.query(`INSERT INTO planned_stops(id,trip,day,position,entry,visit_status,added) VALUES($1,$2,$3,$4,$5,$6,$7)`,
        [stopId, id, stopDay, position, planned, visited ? 'visited' : status !== 'draft' && stopDay <= day ? 'skipped' : 'pending', dateAt(offset - 5)])
    }
    if (status === 'draft' || stopDay > day || (plan && !visited)) continue
    const pinId = demoId(`${key}:pin:${index}`)
    await client.query(`INSERT INTO pins(id,trip,day,position,entry,added) VALUES($1,$2,$3,$4,$5,$6)`,
      [pinId, id, stopDay, position, { ...details, observedOn: dateAt(offset + stopDay - 1).slice(0, 10), ...(plan ? { planStopId: stopId } : {}) }, dateAt(offset + stopDay - 1, 8 + position * 2)])
    if (published && details.ethicalNote) {
      const voters = people.map((_, i) => contributor(i)).filter(person => person !== owner)
      for (const voter of voters.slice(0, 1 + (index % 4))) {
        await client.query('INSERT INTO helpful(traveller,pin) VALUES($1,$2) ON CONFLICT DO NOTHING', [voter, pinId])
      }
    }
  }
  return id
}

async function addRoute(client, tripId, key, day, points) {
  const { rows } = await client.query("SELECT started,day FROM trips WHERE id=$1 AND status IN ('active','archived')", [tripId])
  if (!rows.length || rows[0].day < day) return
  const segment = demoId(`${key}:segment`)
  const firstTime = new Date(rows[0].started)
  firstTime.setUTCDate(firstTime.getUTCDate() + day - 1)
  for (const [index, [lat, lng]] of points.entries()) {
    await client.query(`INSERT INTO route_points(trip,latitude,longitude,day,segment,captured_at,accuracy_m,sample_id)
      VALUES($1,$2,$3,$4,$5,$6,9,$7) ON CONFLICT(sample_id) WHERE sample_id IS NOT NULL DO NOTHING`,
    [tripId, lat, lng, day, segment, new Date(firstTime.getTime() + index * 120000), demoId(`${key}:sample:${index}`)])
  }
}

async function seedRecognition(client, tripIds) {
  // Only fictional demo voters receive simulated timestamps and confirmations.
  await client.query(`INSERT INTO helpful_notifications(traveller,pin,recipient,created_at,read_at)
    SELECT h.traveller,p.id,t.owner,now()-interval '1 day',CASE WHEN h.traveller=$2 THEN now() ELSE NULL END
    FROM helpful h JOIN pins p ON p.id=h.pin JOIN trips t ON t.id=p.trip
    WHERE t.id=ANY($1::uuid[]) AND t.published AND p.moderation_state<>'hidden' AND h.traveller LIKE 'tredit-demo-%' AND h.traveller<>t.owner
      AND btrim(coalesce(p.entry->>'ethicalNote',''))<>'' AND NOT (p.entry ? 'sourceAuthor')
    ON CONFLICT(traveller,pin) DO NOTHING`, [tripIds, contributor(0)])
  await client.query(`WITH readers AS (
    SELECT h.traveller,p.id AS pin,row_number() OVER(PARTITION BY p.id ORDER BY h.traveller) AS position
    FROM helpful h JOIN pins p ON p.id=h.pin JOIN trips t ON t.id=p.trip
    WHERE t.id=ANY($1::uuid[]) AND t.published AND p.moderation_state<>'hidden' AND h.traveller LIKE 'tredit-demo-%' AND h.traveller<>t.owner
      AND btrim(coalesce(p.entry->>'ethicalNote',''))<>'' AND NOT (p.entry ? 'sourceAuthor')
  ) INSERT INTO tip_confirmations(traveller,pin,confirmed_at)
    SELECT traveller,pin,now()-interval '1 day' FROM readers WHERE position<=2 ON CONFLICT(traveller,pin) DO NOTHING`, [tripIds])
}

async function seedTrust(client, publicTrips, owner, ownerTrip, ownerKey) {
  const reportVersion = "md5(p.entry::text || ':' || p.moderation_state || ':' || coalesce(p.moderation_case::text,''))"
  async function pendingReport(key, pinId, voter, kind, details) {
    await client.query(`INSERT INTO tip_reports(id,reporter,author,trip,pin,kind,details,reported_version)
      SELECT $1,$2,t.owner,t.id,p.id,$3,$4,${reportVersion} FROM pins p JOIN trips t ON t.id=p.trip
      WHERE p.id=$5 AND t.published AND p.moderation_state<>'hidden' AND t.owner<>$2 ON CONFLICT DO NOTHING`,
    [demoId(key), voter, kind, details, pinId])
  }
  async function hiddenExample(key, tripId, reporter, appeal) {
    const pinId = demoId(`${key}:pin`), reportId = demoId(`${key}:report`)
    const details = { type: 'spot', title: 'Demo · Advice awaiting correction', locationName: 'Sample location', note: 'Fictional example used to demonstrate a moderation decision.', ethicalNote: 'Confirm current access before visiting.', tipCategory: 'accessibility', observedOn: dateAt(-7).slice(0, 10) }
    await client.query(`INSERT INTO pins(id,trip,day,entry,position,added) SELECT $1,id,1,$2,99,started FROM trips WHERE id=$3 AND published ON CONFLICT(id) DO NOTHING`, [pinId, details, tripId])
    const created = await client.query(`INSERT INTO tip_reports(id,reporter,author,trip,pin,kind,details,reported_version,status,decision,decision_note,reviewer,reviewed_at)
      SELECT $1,$2,t.owner,t.id,p.id,'outdated','Demo report: this sample information needs a fresh observation.',${reportVersion},'resolved','hidden','Demo decision: hide this entry until current advice is reviewed.',$3,now()-interval '2 days'
      FROM pins p JOIN trips t ON t.id=p.trip WHERE p.id=$4 AND t.published ON CONFLICT(id) DO NOTHING RETURNING id`, [reportId, reporter, contributor(5), pinId])
    if (created.rowCount) {
      await client.query("UPDATE pins SET moderation_state='hidden',moderation_case=$2 WHERE id=$1", [pinId, reportId])
      if (appeal) await client.query(`INSERT INTO tip_appeals(id,report,appellant,details) SELECT $1,$2,t.owner,'Demo appeal: the entry has been checked again. Please review its current details.' FROM trips t WHERE t.id=$3 ON CONFLICT DO NOTHING`, [demoId(`${key}:appeal`), reportId, tripId])
    }
  }
  await pendingReport('trust:public-refill', demoId('extra:refill'), contributor(1), 'outdated', 'Demo report: please check whether the refill option is still available.')
  await pendingReport('trust:public-access', demoId('extra:access'), contributor(2), 'correction', 'Demo suggestion: include which entrance has step-free access when known.')
  await hiddenExample('trust:community-hidden', publicTrips[1], contributor(4), true)
  if (owner) {
    await pendingReport(`trust:${ownerKey}:correction`, demoId(`${ownerKey}:published:pin:0`), contributor(1), 'correction', 'Demo suggestion: add where travellers can ask about refill availability.')
    await hiddenExample(`trust:${ownerKey}:hidden`, ownerTrip, contributor(2), false)
  }
  await client.query(`INSERT INTO recognition_signals(kind,subject,details) VALUES('vote-burst',$1,$2) ON CONFLICT(kind,subject) DO NOTHING`, [contributor(3), { votes: 10, readers: 5, windowMinutes: 10, demo: true }])
}

async function seedSpots(client, owner) {
  const examples = [
    ['water', 'Refill inquiry point', 'Palolem, Goa', 15.0097, 74.0232, 'Ask nearby staff about current drinking-water refill options.'],
    ['waste', 'Waste collection inquiry', 'Palolem, Goa', 15.0104, 74.0241, 'Ask about separated rubbish and recycling before leaving the beach.'],
    ['transport', 'Local bus information', 'Canacona, Goa', 15.014, 74.048, 'Ask at the stop about current buses and fares.'],
    ['local-economy', 'Local food stalls', 'Old Jaipur', 26.9239, 75.8267, 'Ask vendors about seasonal dishes and local produce.'],
    ['accessibility', 'Step-free access inquiry', 'Old Jaipur', 26.925, 75.8279, 'Check the current entrance and restroom access with venue staff.'],
    ['culture', 'Heritage visit etiquette', 'Amber, Jaipur', 26.9848, 75.8508, 'Ask permission before photographing people or religious ceremonies.'],
    ['stays', 'Local homestay inquiry', 'Manali', 32.2462, 77.1803, 'Ask hosts about waste separation and heating arrangements.'],
    ['wildlife', 'Respect wildlife', 'Palolem, Goa', 15.0097, 74.0232, 'Leave shells and wildlife undisturbed.'],
    ['water', 'Refill information', 'Rishikesh', 30.0869, 78.2676, 'Ask your accommodation where safe drinking water is available.'],
    ['waste', 'Waste disposal inquiry', 'Leh, Ladakh', 34.1526, 77.5771, 'Find current collection instructions before discarding rubbish.'],
    ['transport', 'Water transport information', 'Alappuzha, Kerala', 9.4981, 76.3388, 'Check current ferry departures with station staff.'],
    ['accessibility', 'Transit accessibility inquiry', 'Singapore', 1.3521, 103.8198, 'Ask station staff about step-free connections.'],
    ['transport', 'Transit information inquiry', 'Lisbon, Portugal', 38.7223, -9.1393, 'Check local transport information before travelling.'],
  ]
  const backing = []
  for (const [index, sample] of examples.entries()) {
    const [category, title, place, lat, lng, advice] = sample
    const contributorId = index === 1 && owner ? owner : contributor(index % people.length)
    const key = index === 1 && owner ? 'spot:owner:' + owner : 'spot:' + index
    const tripId = demoId(key), pinId = demoId(key + ':pin')
    const source = index === 7 ? demoId('community:0:pin:2') : null
    const entry = { type: 'spot', title: 'Demo - ' + title, locationName: place, lat, lng, ethicalNote: 'Fictional demo example. ' + advice, note: 'Current details need checking by a traveller.', tipCategory: category, observedOn: dateAt(-3).slice(0,10), shareDirections: true, locationSource: 'map', ...(source ? { sourceAuthor: people[0] + ' (Demo)' } : {}) }
    const actualOwner = source ? contributor(0) : contributorId
    const inserted = await client.query("INSERT INTO trips(id,owner,title,destination,status,published,is_spot,finished) VALUES($1,$2,$3,$4,'archived',true,true,now()) ON CONFLICT(id) DO NOTHING RETURNING id", [tripId, actualOwner, entry.title, place])
    if (inserted.rowCount) {
      await client.query('INSERT INTO pins(id,trip,day,entry) VALUES($1,$2,1,$3)', [pinId, tripId, entry])
      await client.query('INSERT INTO community_spots(pin,source_pin,from_diary,latitude,longitude,category,search_text) VALUES($1,$2,$3,$4,$5,$6,$7)', [pinId, source, Boolean(source), lat, lng, category, [entry.title, place, advice, category].join(' ')])
      if (!source) for (const voter of [contributor(4), contributor(5)].filter(id => id !== actualOwner)) await client.query('INSERT INTO helpful(traveller,pin) VALUES($1,$2) ON CONFLICT DO NOTHING', [voter,pinId])
    }
    backing.push(tripId)
  }
  await seedRecognition(client, backing)
}

async function seed() {
  if (process.env.NODE_ENV === 'production' || !['localhost', '127.0.0.1', '[::1]'].includes(new URL(process.env.DATABASE_URL).hostname)) {
    throw new Error('Demo seeding is only available against a local development database.')
  }
  const args = process.argv.slice(2)
  const ownerArg = args.find(arg => arg.startsWith('--owner='))?.slice('--owner='.length)
  const { rows: accounts } = await db.query("SELECT id FROM travellers WHERE id NOT LIKE 'tredit-demo-%' ORDER BY id")
  const owner = args.includes('--community-only') ? null : ownerArg || (accounts.length === 1 ? accounts[0].id : null)
  if (owner && !accounts.some(account => account.id === owner)) throw new Error('Choose an existing traveller account.')
  if (!owner && !args.includes('--community-only')) throw new Error('Sign in first, or select an existing traveller with --owner=<traveller ID>. Use --community-only to seed public diaries only.')
  const photoTargets = []
  await transaction(async client => {
    for (const [index, name] of people.entries()) {
      await client.query('INSERT INTO travellers(id,name) VALUES($1,$2) ON CONFLICT(id) DO NOTHING', [contributor(index), `${name} (Demo)`])
      await client.query(`INSERT INTO traveller_profiles(traveller,bio,interests,preferences,is_public,show_stats,show_followers,show_following,show_preferences)
        VALUES($1,$2,$3,$4,true,true,true,true,true) ON CONFLICT(traveller) DO NOTHING`,[contributor(index),'Fictional demo traveller exploring responsibly.',['Local food','Nature','Public transport'],'Slow travel and local experiences.'])

    }
    const publicTrips = []
    for (const [index, journey] of journeys.entries()) {
      publicTrips.push(await addTrip(client, { key: `community:${index}`, owner: contributor(index), journey, status: 'archived', published: true, offset: -9 - index * 7, photoTargets }))
    }
    // Additional examples make every discovery category available in the demo.
    for (const [key, tripId, category, stop] of [
      ['refill', publicTrips[0], 'water', [2, 'spot', 'Finding a drinking-water refill point', 'Palolem', '', 'Ask your host where you can refill with safe drinking water before heading out. Carry a clean reusable bottle.']],
      ['access', publicTrips[1], 'accessibility', [1, 'spot', 'Check step-free access before a visit', 'Old Jaipur', '', 'Ask venue staff which entrances are step-free and whether accessible restrooms are available before buying a ticket.']],
    ]) {
      await client.query(`INSERT INTO pins(id,trip,day,entry,position,added)
        SELECT $1,t.id,$2,$3::jsonb || jsonb_build_object('observedOn',to_char(t.started+($2::int-1)*interval '1 day','YYYY-MM-DD')),(SELECT coalesce(max(p.position),0)+1 FROM pins p WHERE p.trip=t.id AND p.day=$2),t.started + ($2::int-1)*interval '1 day'
        FROM trips t WHERE t.id=$4 AND t.published ON CONFLICT(id) DO NOTHING`,
      [demoId(`extra:${key}`), stop[0], entry(stop, category), tripId])
      await client.query("UPDATE pins SET entry=entry || jsonb_build_object('observedOn',to_char(added,'YYYY-MM-DD')) WHERE id=$1 AND NOT (entry ? 'observedOn') AND entry->>'ethicalNote'=$2", [demoId(`extra:${key}`), stop[5]])
    }
    await seedSpots(client, owner)
    if (!owner) {
      await seedRecognition(client, publicTrips)
      await seedTrust(client, publicTrips)
      return
    }
    const key = `owner:${owner}`
    const shared = await addTrip(client, { key: 'shared:kerala', owner: contributor(2), journey: journeys[2], title: 'A private backwater diary shared with you', status: 'archived', offset: -21, photoTargets })
    await client.query('INSERT INTO shares(trip,recipient) VALUES($1,$2) ON CONFLICT DO NOTHING', [shared, owner])
    const { rows: activeTrips } = await client.query("SELECT id FROM trips WHERE owner=$1 AND status='active'", [owner])
    const active = activeTrips.length > 0
    if (!active || activeTrips[0]?.id === demoId(`${key}:active`)) {
      const id = await addTrip(client, { key: `${key}:active`, owner, journey: journeys[1], title: 'Currently exploring Jaipur', status: 'active', day: 2, offset: -1, plan: true, photoTargets })
      await addRoute(client, id, key, 1, [[26.9239, 75.8267], [26.9242, 75.8270], [26.9245, 75.8273], [26.9248, 75.8276], [26.9250, 75.8279]])
      await addRoute(client, id, `${key}:day2`, 2, [[26.9848, 75.8508], [26.9851, 75.8510], [26.9855, 75.8513], [26.9858, 75.8516]])
    }
    const coastal = await addTrip(client, { key: `${key}:published`, owner, journey: journeys[0], title: 'My coastal weekend', status: 'archived', published: true, offset: -32, plan: true, photoTargets })
    await addRoute(client, coastal, `${key}:coastal`, 2, [[15.0097, 74.0232], [15.0094, 74.0230], [15.0091, 74.0228], [15.0088, 74.0226]])
    const mountains = await addTrip(client, { key: `${key}:private`, owner, journey: journeys[3], title: 'Mountain memories', status: 'archived', offset: -64, photoTargets })
    await addRoute(client, mountains, `${key}:mountains`, 2, [[32.2462, 77.1803], [32.2465, 77.1806], [32.2468, 77.1808]])
    await addTrip(client, { key: `${key}:plan`, owner, journey: journeys[5], title: 'Planning a Ladakh adventure', status: 'draft', offset: 24, plan: true, photoTargets })
    await addTrip(client, { key: `${key}:import`, owner, journey: journeys[2], title: 'Kerala trip inspired by Meera', status: 'draft', offset: 45, source: publicTrips[2], plan: true, sourceAuthor: `${people[2]} (Demo)`, photoTargets })
    for (const index of [0, 2, 4]) {
      await client.query('INSERT INTO bookmarks(traveller,trip) VALUES($1,$2) ON CONFLICT DO NOTHING', [owner, publicTrips[index]])
    }
    for (const index of [0, 2]) {
      await client.query('INSERT INTO follows(traveller,contributor) VALUES($1,$2) ON CONFLICT DO NOTHING', [owner, contributor(index)])
    }
    await client.query('INSERT INTO helpful(traveller,pin) SELECT $1,id FROM pins WHERE id=$2 ON CONFLICT DO NOTHING', [owner, demoId('community:0:pin:2')])
    await client.query('INSERT INTO shares(trip,recipient) SELECT id,$2 FROM trips WHERE id=$1 ON CONFLICT DO NOTHING', [demoId(`${key}:private`), contributor(1)])
    // Add independent saved places once, without duplicating existing saves.
    for (const pin of [demoId('community:0:pin:2'),demoId('community:1:pin:0'),demoId('spot:0:pin')]) {
      await client.query('INSERT INTO saved_entries(traveller,pin) SELECT $1,id FROM pins WHERE id=$2 ON CONFLICT DO NOTHING',[owner,pin])
    }
    await client.query(`INSERT INTO traveller_profiles(traveller,bio,interests,preferences) VALUES($1,$2,$3,$4) ON CONFLICT(traveller) DO NOTHING`,[owner,'Demo profile - edit this biography to make it yours.',['Photography','Local food','Nature'],'Demo preference - slower travel and public transport.'])
    await client.query(`INSERT INTO personal_visits(id,traveller,city,region,country,latitude,longitude,visited_on) VALUES($1,$2,'Demo - Alappuzha','Kerala','India',9.4981,76.3388,$3) ON CONFLICT(id) DO NOTHING`,[demoId(key+':visit'),owner,dateAt(-40).slice(0,10)])
    // One viewer and one editor sample for the development account, plus collaborators on its upcoming plan.
    for (const [index,role] of ['viewer','editor'].entries()) {
      const sharedPlan=await addTrip(client,{key:`${key}:collaboration:${role}`,owner:contributor(index),journey:journeys[index],title:`Demo shared plan - ${role} access`,status:'draft',offset:35+index*5,plan:true,photoTargets})
      await client.query("INSERT INTO plan_collaborators(trip,traveller,role) SELECT id,$2,$3 FROM trips WHERE id=$1 AND status='draft' ON CONFLICT DO NOTHING",[sharedPlan,owner,role])
      await client.query("INSERT INTO plan_collaborators(trip,traveller,role) SELECT id,$2,$3 FROM trips WHERE id=$1 AND status='draft' ON CONFLICT DO NOTHING",[demoId(key+':plan'),contributor(index),role])
    }
    await client.query(`INSERT INTO traveller_reports(id,reporter,subject,reason,details) VALUES($1,$2,$3,'spam','Fictional demo report for moderator review.') ON CONFLICT DO NOTHING`,[demoId('traveller-report'),contributor(0),contributor(1)])
    await client.query(`INSERT INTO interaction_feedback(traveller,comments,questions,replies,notifications,feedback) VALUES($1,true,true,false,'digest','Fictional demo feedback.') ON CONFLICT DO NOTHING`,[contributor(3)])
    await seedRecognition(client, [...publicTrips, coastal])
    await seedTrust(client, publicTrips, owner, coastal, key)
  })

  if (args.includes('--photos')) {
    // Use the existing catalog's pictures, and store each attachment through the normal authenticated photo service.
    for (const target of photoTargets) {
      let photoId
      try {
        const destination = destinations.find(item => item.name === target.destination)
        const response = await fetch(destination.image, { signal: AbortSignal.timeout(15000) })
        if (!response.ok) throw new Error('Image unavailable')
        const bytes = Buffer.from(await response.arrayBuffer())
        const mime = response.headers.get('content-type')?.split(';')[0]
        photoId = await uploadPhoto(`data:${mime};base64,${bytes.toString('base64')}`)
        const result = await db.query("UPDATE pins SET entry=entry || jsonb_build_object('photoId',$2::text) WHERE id=$1 AND NOT (entry ? 'photoId')", [target.pinId, photoId])
        if (!result.rowCount) await removePhoto(photoId)
      } catch (error) {
        if (photoId) await removePhoto(photoId).catch(() => {})
        console.log(`Skipped sample photo for ${target.destination} (${error.name}).`)
      }
    }
  }
  const result = await snapshot(owner || contributor(0))
  const samples = result.trips.filter(trip => trip.title.startsWith('Demo · '))
  const { rows: [spots] } = await db.query("SELECT count(*)::int AS count FROM community_spots s JOIN pins p ON p.id=s.pin WHERE p.entry->>'title' LIKE 'Demo - %'")
  console.log('Demo map spots:', spots.count)
  console.log('Demo diaries visible:', samples.length)
  console.log('Published:', samples.filter(trip => trip.visibility === 'published').length, '| Active:', samples.filter(trip => trip.status === 'active').length, '| Upcoming:', samples.filter(trip => trip.status === 'draft').length)
  console.log('Diary entries:', samples.reduce((sum, trip) => sum + trip.pins.length, 0), '| Planned stops:', samples.reduce((sum, trip) => sum + trip.plannedStops.length, 0), '| Photos:', samples.reduce((sum, trip) => sum + trip.pins.filter(pin => pin.hasPhoto).length, 0))
}

try {
  await seed()
} catch (error) {
  console.error('Demo seed failed:', error.code || error.message)
  process.exitCode = 1
} finally {
  await db.end()
}
