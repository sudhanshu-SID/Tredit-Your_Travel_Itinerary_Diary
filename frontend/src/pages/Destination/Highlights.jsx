import { MapPin, ArrowUpRight } from 'lucide-react'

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

function mapUrl(query) {
  return 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(query)
}

export default function Highlights({ dest }) {
  const guide = dest.guide?.[0]
  const [intro,...places] = guides[dest.slug] || [guide?.intro,...(guide?.places || [])]
  const target = dest.lat != null && dest.lng != null ? [dest.lat,dest.lng].join(',') : [dest.name,dest.region].join(', ')
  return <section className="journal-panel p-5 sm:p-7 space-y-4" aria-label="Destination overview">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-2xl font-extrabold">{dest.name} at a glance</h2>
      <a href={mapUrl(target)} target="_blank" rel="noreferrer" className="action gap-2"><MapPin size={16}/>Open {dest.name} in Google Maps</a>
    </div>
    {intro && <p className="max-w-3xl leading-relaxed text-on-surface-variant">{intro}</p>}
    {places.length > 0 && <>
      <h3 className="font-bold">Popular sights in and around {dest.name}</h3>
      <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{places.map(place=><li key={place}>
        <a className="flex h-full items-center justify-between gap-2 rounded-[10px] bg-primary/10 p-4 font-semibold text-primary hover:underline" href={mapUrl([place,dest.name,dest.region,dest.country || 'India'].join(', '))} target="_blank" rel="noreferrer">{place}<ArrowUpRight size={17}/></a>
      </li>)}</ul>
    </>}
  </section>
}
