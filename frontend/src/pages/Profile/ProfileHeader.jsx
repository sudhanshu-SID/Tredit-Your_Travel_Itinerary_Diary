export default function ProfileHeader({person, avatar}) {
  const stats=[
    ['Contributions',person.stats?.contributions],
    ['Followers',person.followerCount ?? person.followers?.length],
    ['Following',person.followingCount ?? person.following?.length],
    ['Helpful votes',person.stats?.score]
  ]
  return <header className="flex flex-wrap items-start gap-5 border-b border-outline-variant/40 pb-5">
    {avatar ? <img alt="" src={avatar} className="h-20 w-20 rounded-full object-cover sm:h-24 sm:w-24"/> :
      <span className="grid h-20 w-20 place-items-center rounded-full bg-primary text-3xl font-bold text-white">{person.name?.[0]?.toUpperCase()}</span>}
    <div className="min-w-0 flex-1">
      <h2 className="break-words text-2xl">{person.name}</h2>
      {person.handle&&<p className="select-all break-all font-semibold text-primary">@{person.handle}</p>}
      {person.bio&&<p className="mt-2 max-w-xl whitespace-pre-wrap break-words">{person.bio}</p>}
    </div>
    <dl className="flex w-full flex-wrap gap-x-6 gap-y-3">
      {stats.filter(([,v])=>v!=null).map(([label,value])=><div key={label} className="flex flex-col-reverse">
        <dt className="text-xs font-medium text-on-surface-variant">{label}</dt>
        <dd className="text-xl font-bold">{value}</dd>
      </div>)}
    </dl>
  </header>
}
