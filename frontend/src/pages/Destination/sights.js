import nearby from './nearbySights.json' with { type: 'json' }

const guides = {
  "manali": [
    "In the upper Kullu Valley, Manali sits beside the Beas River. Start in the cedar forest near town, then head up the valley for mountain views.",
    "Hadimba Devi Temple",
    "Old Manali",
    "Solang Valley"
  ],
  "jaipur": [
    "The Pink City combines a walled market district with hilltop forts. Hawa Mahal and the observatory are in the old city, while Amber Fort lies to the north.",
    "Hawa Mahal",
    "Jantar Mantar",
    "Amber Fort"
  ],
  "goa": [
    "Goa stretches from the Arabian Sea to the Western Ghats. Pair the historic churches of Old Goa with a walk through Panaji or a day on the southern coast.",
    "Basilica of Bom Jesus",
    "Fontainhas Panaji",
    "Palolem Beach"
  ],
  "kerala": [
    "Kerala links coastal towns, backwater canals and the tea hills of the Western Ghats. Allow separate days for the coast and the mountains.",
    "Fort Kochi",
    "Alappuzha Beach",
    "Munnar Tea Museum"
  ],
  "rishikesh": [
    "The Ganges runs through this foothill town known for its ashrams, riverfront steps and suspension bridges.",
    "Triveni Ghat",
    "Ram Jhula",
    "The Beatles Ashram"
  ],
  "ladakh": [
    "High desert valleys and hilltop monasteries surround Leh. The palace overlooks the old town, with views across the Indus valley.",
    "Leh Palace",
    "Shanti Stupa Leh",
    "Thiksey Monastery"
  ],
  "palolem": [
    "A crescent beach forms the heart of this South Goa village. Patnem is another beach just to the south.",
    "Palolem Beach",
    "Patnem Beach"
  ],
  "hawa-mahal": [
    "The Palace of Winds faces a busy Jaipur market. Rows of small latticed windows form its distinctive pink facade.",
    "Hawa Mahal Jaipur",
    "City Palace Jaipur"
  ],
  "alappuzha": [
    "Also called Alleppey, this coastal town connects the Arabian Sea with the canals of the Kerala backwaters.",
    "Alappuzha Lighthouse",
    "Alappuzha Beach"
  ],
  "jagatsukh": [
    "This village south of Manali is known for traditional temples along the Kullu Valley route to Naggar.",
    "Jagatsukh Shiva Temple",
    "Sandhya Gayatri Temple"
  ]
}

export function mapUrl(query) {
  return 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(query)
}

export function destinationSights(dest) {
  const guide = dest.guide?.[0]
  const [intro,...original] = Object.hasOwn(guides,dest.slug)
    ? guides[dest.slug] : [guide?.intro,...(guide?.places || [])]
  const additional = Object.hasOwn(nearby,dest.slug) ? nearby[dest.slug] : []
  const names = [...new Set([...original,...additional])].slice(0,5)
  const area = dest.kind === 'landmark' ? dest.region : dest.name
  const places = names.map(name => {
    const query = [...new Set([name,area,dest.region,dest.country || 'India'].filter(Boolean))].join(', ')
    return {name,href:mapUrl(query)}
  })
  return {intro,places}
}
