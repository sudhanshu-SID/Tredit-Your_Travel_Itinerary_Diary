import { Link, useLocation } from 'react-router-dom'
import { Home, Compass, Plus, Wallet, User } from 'lucide-react'
import { useStore } from '../../store/useStore'

const navItems = [
  { to: '/', Icon: Home, label: 'Home' },
  { to: '/explore', Icon: Compass, label: 'Explore' },
  { to: '/trip', Icon: Plus, label: 'Diary', isSpecial: true },
  { to: '/ledger', Icon: Wallet, label: 'My trips' },
  { to: '/profile', Icon: User, label: 'Profile' },
]

export default function BottomNav() {
  const { pathname }=useLocation()
  const diary = useStore(state => state.trips.find(trip=>pathname === '/trip/'+trip.id))
  const owner = useStore(state=>state.user?.id)
  const activePath = pathname.startsWith('/trip/') ? (diary && diary.createdByUserId!==owner && diary.visibility==='published'?'/explore':'/ledger') : pathname.startsWith('/plan/')?'/ledger':pathname.startsWith('/destination/')||pathname.startsWith('/explore/')||pathname.startsWith('/traveller/')?'/explore':pathname
  const unreadHelpful = useStore(state => state.unreadHelpful)
  return (
    <nav
      aria-label="Main navigation"
      className="app-nav fixed bottom-0 left-0 w-full z-[100] bg-white/80 backdrop-blur-3xl border-t border-outline-variant/10 flex justify-around items-end px-4 pt-3 pb-6 shadow-[0_-10px_40px_-15px_rgba(0,0,0,0.1)]"
    >
      {navItems.map((item) => {
        const { to, Icon, label, isSpecial } = item
        const isActive=activePath===to
        return (
          <Link
            key={to}
            to={to}
            className={
              `flex flex-col items-center gap-1 min-w-0 min-h-11 flex-1 px-1 transition-colors duration-200 lg:flex-none lg:w-full ${
                isSpecial
                  ? ''
                  : isActive
                    ? 'text-primary'
                    : 'text-on-surface-variant dark:text-slate-300 hover:text-on-surface-variant'
              }`
            }
            aria-current={isActive?'page':undefined}
          >
            <>
                {isSpecial ? (
                  <div
                    className={`w-14 h-14 rounded-full flex items-center justify-center -mt-8 shadow-lg border-[3px] border-white transition-all duration-300 active:scale-90 ${
                      isActive
                        ? 'bg-gradient-to-tr from-primary to-primary-container shadow-primary/40 rotate-90'
                        : 'gradient-primary shadow-primary/30'
                    }`}
                  >
                    <Icon size={28} aria-hidden="true" className="text-white" strokeWidth={2.5} />
                  </div>
                ) : (
                  <span className="relative inline-flex">
                    <Icon size={24} aria-hidden="true" strokeWidth={isActive ? 2.5 : 2} className={isActive ? 'drop-shadow-sm' : ''} />
                    {label === 'Profile' && unreadHelpful > 0 && <span className="absolute -right-2 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-secondary px-1 text-[10px] font-bold text-white" aria-label={`${unreadHelpful} unread helpful votes`}>{unreadHelpful > 99 ? '99+' : unreadHelpful}</span>}
                  </span>
                )}
                <span
                  className={`text-[11px] font-semibold whitespace-nowrap transition-colors duration-300 ${
                    isSpecial ? (isActive ? 'text-primary' : 'text-on-surface-variant dark:text-slate-300') : ''
                  }`}
                >
                  {label}
                </span>
            </>
          </Link>
        )
      })}
    </nav>
  )
}
