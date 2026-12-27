-- Immutable initial editorial catalog. Preserve all existing destination edits.
INSERT INTO destinations(slug,name,region,country,kind,latitude,longitude,zoom,image,featured,aliases,guide)
SELECT slug,name,region,country,kind,lat,lng,zoom,image,featured,coalesce(aliases,''),guide
FROM jsonb_to_recordset($catalog$
[
  {
    "slug": "manali",
    "name": "Manali",
    "region": "Himachal Pradesh",
    "country": "India",
    "kind": "town",
    "lat": 32.2396,
    "lng": 77.1887,
    "zoom": 12,
    "featured": 1,
    "image": "https://images.unsplash.com/photo-1626621341517-bbf3d9990a23?w=800&q=80",
    "aliases": "Kullu Old Manali",
    "guide": [
      {
        "title": "Travel through the valley",
        "text": "Check the regional bus connections and group your stops around the town. Bring your rubbish back from nature trails and ask before photographing ceremonies.",
        "source": "https://himachaltourism.gov.in/destination/manali/",
        "sourceName": "Himachal Tourism",
        "reviewedOn": "2026-12-21"
      }
    ]
  },
  {
    "slug": "goa",
    "name": "Goa",
    "region": "Goa",
    "country": "India",
    "kind": "region",
    "lat": 15.2993,
    "lng": 74.124,
    "zoom": 10,
    "featured": 2,
    "image": "https://images.unsplash.com/photo-1512343879784-a960bf40e7f2?w=800&q=80",
    "aliases": "Konkan Palolem Panaji Canacona Margao",
    "guide": [
      {
        "title": "Explore the coast thoughtfully",
        "text": "Consider local bus connections to beach areas. Choose locally run stays, carry a refillable bottle and check where rubbish can be disposed of before leaving the beach.",
        "source": "https://goa-tourism.com/popular-destination/canacona/",
        "sourceName": "Goa Tourism Development Corporation",
        "reviewedOn": "2026-12-21"
      }
    ]
  },
  {
    "slug": "jaipur",
    "name": "Jaipur",
    "region": "Rajasthan",
    "country": "India",
    "kind": "city",
    "lat": 26.9124,
    "lng": 75.7873,
    "zoom": 12,
    "featured": 3,
    "image": "https://images.unsplash.com/photo-1477587458883-47145ed94245?w=800&q=80",
    "aliases": "Pink City Amber Hawa Mahal",
    "guide": [
      {
        "title": "Heritage and local livelihoods",
        "text": "Consider walking connected heritage stops or using local buses. Purchase from local artisans, respect residents and ask venue staff about photography and accessible entrances.",
        "source": "https://www.tourism.rajasthan.gov.in/jaipur.html",
        "sourceName": "Rajasthan Tourism",
        "reviewedOn": "2026-12-21"
      }
    ]
  },
  {
    "slug": "kerala",
    "name": "Kerala",
    "region": "Kerala",
    "country": "India",
    "kind": "region",
    "lat": 10.8505,
    "lng": 76.2711,
    "zoom": 9,
    "featured": 4,
    "image": "https://images.unsplash.com/photo-1602216056096-3b40cc0c9944?w=800&q=80",
    "aliases": "Alappuzha Alleppey Kumarakom backwaters",
    "guide": [
      {
        "title": "Support community-led tourism",
        "text": "Explore the Responsible Tourism Mission's village experiences and locally provided services. Ask accommodation and boat operators how they handle waste and wastewater.",
        "source": "https://www.keralatourism.org/responsible-tourism/",
        "sourceName": "Kerala Responsible Tourism Mission",
        "reviewedOn": "2026-12-21"
      }
    ]
  },
  {
    "slug": "rishikesh",
    "name": "Rishikesh",
    "region": "Uttarakhand",
    "country": "India",
    "kind": "city",
    "lat": 30.0869,
    "lng": 78.2676,
    "zoom": 12,
    "featured": 5,
    "image": "https://images.unsplash.com/photo-1582510003544-4d00b7f74220?w=800&q=80",
    "aliases": "Ganga yoga ashrams",
    "guide": [
      {
        "title": "Respect the river and sacred places",
        "text": "Check train and bus options before your visit. Take your waste with you, ask about customs at ashrams and keep quiet during ceremonies.",
        "source": "https://www.uttarakhandtourism.gov.in/destination/rishikesh",
        "sourceName": "Uttarakhand Tourism",
        "reviewedOn": "2026-12-21"
      }
    ]
  },
  {
    "slug": "ladakh",
    "name": "Ladakh",
    "region": "Ladakh",
    "country": "India",
    "kind": "region",
    "lat": 34.15,
    "lng": 77.58,
    "zoom": 10,
    "featured": 6,
    "image": "https://images.unsplash.com/photo-1537996194471-e657df975ab4?w=800&q=80",
    "aliases": "Leh Nubra Zanskar",
    "guide": [
      {
        "title": "Travel with care in high-altitude areas",
        "text": "Read the official travel advisory before scheduling your itinerary. Allow time for acclimatization as directed, conserve water, leave no litter and respect monastery customs.",
        "source": "https://tourism.ladakh.gov.in/advisory",
        "sourceName": "Ladakh Tourism travel advisory",
        "reviewedOn": "2026-12-21"
      }
    ]
  },
  {
    "slug": "palolem",
    "name": "Palolem",
    "region": "Goa",
    "country": "India",
    "kind": "village",
    "lat": 15.0097,
    "lng": 74.0232,
    "zoom": 14,
    "aliases": "Canacona South Goa Palolem Beach",
    "guide": [
      {
        "title": "Visit the beach respectfully",
        "text": "Check transport from Canacona and Margao before departure. Ask local hosts about refill and waste facilities and leave marine life undisturbed.",
        "source": "https://www.goa.gov.in/places/palolem-beach/",
        "sourceName": "Government of Goa",
        "reviewedOn": "2026-12-21"
      }
    ]
  },
  {
    "slug": "hawa-mahal",
    "name": "Hawa Mahal",
    "region": "Jaipur, Rajasthan",
    "country": "India",
    "kind": "landmark",
    "lat": 26.9239,
    "lng": 75.8267,
    "zoom": 15,
    "aliases": "Palace of Winds Pink City",
    "guide": [
      {
        "title": "Visit the old city on foot or by bus",
        "text": "The official visitor page lists city buses among ways to reach the landmark. Check current visiting details and avoid obstructing shop entrances and pedestrian routes.",
        "source": "https://www.tourism.rajasthan.gov.in/hawa-mahal.html",
        "sourceName": "Rajasthan Tourism",
        "reviewedOn": "2026-12-21"
      }
    ]
  },
  {
    "slug": "alappuzha",
    "name": "Alappuzha",
    "region": "Kerala",
    "country": "India",
    "kind": "city",
    "lat": 9.4981,
    "lng": 76.3388,
    "zoom": 12,
    "aliases": "Alleppey backwaters",
    "guide": [
      {
        "title": "Respect the backwaters",
        "text": "Choose locally operated experiences and ask about waste handling before booking boat trips. Respect the everyday lives of residents on the waterways.",
        "source": "https://www.keralatourism.org/districts/alappuzha/",
        "sourceName": "Kerala Tourism",
        "reviewedOn": "2026-12-21"
      }
    ]
  },
  {
    "slug": "jagatsukh",
    "name": "Jagatsukh",
    "region": "Manali, Himachal Pradesh",
    "country": "India",
    "kind": "village",
    "lat": 32.196,
    "lng": 77.199,
    "zoom": 13,
    "aliases": "Kullu valley",
    "guide": [
      {
        "title": "Visit a village with care",
        "text": "Confirm access and transport locally, ask before entering religious places and support locally run services.",
        "source": "https://himachaltourism.gov.in/destination/manali/",
        "sourceName": "Himachal Tourism",
        "reviewedOn": "2026-12-21"
      }
    ]
  }
]
$catalog$::jsonb) AS d(slug text,name text,region text,country text,kind text,lat float8,lng float8,zoom int,image text,featured int,aliases text,guide jsonb)
ON CONFLICT(slug) DO NOTHING;
