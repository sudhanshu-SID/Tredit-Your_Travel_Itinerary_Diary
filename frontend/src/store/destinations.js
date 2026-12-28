import { destinationPhoto } from '../utils/destinationPhoto.js'
export const destinations = [
  {
    slug: 'manali',
    lat: 32.2396, lng: 77.1887,
    name: 'Manali',
    region: 'Himachal Pradesh',
    image: destinationPhoto('Manali'),
  },
  {
    slug: 'goa',
    lat: 15.2993, lng: 74.124,
    name: 'Goa',
    region: 'India',
    image: destinationPhoto('Goa'),
  },
  {
    slug: 'jaipur',
    lat: 26.9124, lng: 75.7873,
    name: 'Jaipur',
    region: 'Rajasthan',
    image: destinationPhoto('Jaipur'),
  },
  {
    slug: 'kerala',
    lat: 10.8505, lng: 76.2711,
    name: 'Kerala',
    region: 'India',
    image: destinationPhoto('Kerala'),
  },
  {
    slug: 'rishikesh',
    lat: 30.0869, lng: 78.2676,
    name: 'Rishikesh',
    region: 'Uttarakhand',
    image: destinationPhoto('Rishikesh'),
  },
  {
    slug: 'ladakh',
    lat: 34.15, lng: 77.58,
    name: 'Ladakh',
    region: 'Jammu & Kashmir',
    image: destinationPhoto('Ladakh'),
  },
]
