import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  BellRing,
  Check,
  Clock,
  Megaphone,
  MessageCircle,
  PartyPopper,
  ReceiptText,
  Search,
  Wrench,
} from 'lucide-react'
import './full-screen-landing-carousel.css'

function getTheme() {
  const savedTheme = localStorage.getItem('wevone-theme')
  if (savedTheme === 'dark' || savedTheme === 'light') return savedTheme
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

export function FullScreenLandingCarousel() {
  const beltRef = useRef<HTMLDivElement>(null)
  const [theme] = useState(getTheme)
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches

  useEffect(() => {
    function fit() {
      const belt = beltRef.current
      if (!belt) return
      const zoom = Math.min(1.25, (window.innerHeight - 44) / 740)
      belt.style.zoom = String(Math.max(0.1, zoom))
    }

    fit()
    window.addEventListener('resize', fit)
    return () => window.removeEventListener('resize', fit)
  }, [])

  const slides = (
    <>
          <article className="wev-slide wev-slide-green">
            <h2>Your village, in your pocket</h2>
            <p className="wev-slide-subtitle">One app for dues, news and the village map.</p>
            <div className="wev-slide-stats">
              <div><b>130+</b><span>Homes mapped</span></div>
              <div><b>4+</b><span>Ways to pay</span></div>
              <div><b>24/7</b><span>Access</span></div>
            </div>
            <img alt="" className="wev-cat wev-cat-hero" src="/wevone-cat-wave.webp" />
            <div className="wev-phone">
              <div className="wev-phone-screen">
                <div className="wev-mini">Good morning,</div>
                <div className="wev-phone-heading">Gabriel Solis!</div>
                <div className="wev-due wev-home-due">
                  <div className="wev-mini">Amount due · Block 5 Lot 12</div>
                  <div className="wev-amount">₱1,450.00</div>
                  <div className="wev-pay">Pay now</div>
                </div>
                <div className="wev-row"><div className="wev-icon"><ReceiptText size={15} /></div><div><b>November dues</b><small>GCash</small></div><div className="wev-row-right wev-paid">Paid</div></div>
                <div className="wev-row"><div className="wev-icon"><Megaphone size={15} /></div><div><b>Water service notice</b><small>Pinned</small></div></div>
              </div>
            </div>
          </article>

          <article className="wev-slide">
            <h2>Pay dues in seconds</h2>
            <p className="wev-slide-subtitle">GCash, Maya, or card. No more waiting for the collector.</p>
            <div className="wev-bubble wev-pay-bubble">Meow! Don’t forget to pay your monthly HOA dues.</div>
            <img alt="" className="wev-cat wev-cat-pay" src="/wevone-cat-pose.webp" />
            <div className="wev-phone">
              <div className="wev-phone-screen">
                <div className="wev-phone-heading">Pay dues</div>
                <div className="wev-mini">December 2026</div>
                <div className="wev-due"><div className="wev-mini">Total</div><div className="wev-amount">₱500.00</div></div>
                <div className="wev-methods"><div className="wev-method-selected">GCash</div><div>Maya</div><div>Card</div><div>Bank</div></div>
                <div className="wev-due wev-continue"><div>Continue to GCash</div></div>
              </div>
            </div>
          </article>

          <article className="wev-slide wev-slide-sand">
            <h2>Never miss an HOA notice</h2>
            <p className="wev-slide-subtitle">News, events and reminders land right on your phone.</p>
            <div className="wev-phone">
              <div className="wev-phone-screen">
                <div className="wev-phone-heading">Announcements</div>
                <div className="wev-row wev-announcement-row"><div className="wev-icon wev-blue"><Megaphone size={15} /></div><div><span className="wev-tag wev-tag-pinned">PINNED</span> <span className="wev-tag">MAINTENANCE</span><b>Water service notice</b><small>Dec 9, 2026</small></div></div>
                <div className="wev-row wev-announcement-row"><div className="wev-icon wev-orange"><PartyPopper size={15} /></div><div><span className="wev-tag wev-tag-event">EVENT</span><b>Community clean-up</b><small>Dec 9, 2026</small></div></div>
                <div className="wev-row wev-announcement-row"><div className="wev-icon wev-blue"><Clock size={15} /></div><div><span className="wev-tag">GENERAL</span><b>HOA office hours</b><small>Dec 9, 2026</small></div></div>
              </div>
            </div>
            <div className="wev-float wev-announcement-float"><BellRing size={14} /> 3 new updates</div>
            <img alt="" className="wev-cat wev-cat-announcement" src="/wevone-cat-wave.webp" />
          </article>

          <article className="wev-slide wev-slide-dark">
            <h2>Find any house on the map</h2>
            <p className="wev-slide-subtitle">Search by house number. Open to residents and visitors.</p>
            <div className="wev-phone">
              <div className="wev-map-screen">
                <div className="wev-map">
                  <i className="wev-map-road wev-map-road-one" />
                  <i className="wev-map-road wev-map-road-two" />
                  <i className="wev-map-road wev-map-road-three" />
                  <span className="wev-pin wev-pin-1" /><span className="wev-pin wev-pin-2" /><span className="wev-pin wev-pin-3" />
                  <span className="wev-pin wev-pin-4" /><span className="wev-pin wev-pin-big" /><span className="wev-pin wev-pin-5" />
                  <span className="wev-pin wev-pin-6" /><span className="wev-pin wev-pin-7" />
                </div>
                <div className="wev-map-search"><Search size={13} /> House No. 12</div>
                <div className="wev-map-found"><b>House No. 12</b><br /><small>Wood Estate Village Phase 1</small></div>
              </div>
            </div>
            <img alt="" className="wev-cat wev-cat-map" src="/wevone-cat-pose.webp" />
          </article>

          <article className="wev-slide wev-slide-green">
            <h2>Every receipt, saved</h2>
            <p className="wev-slide-subtitle">See all your bills and payments in one dashboard.</p>
            <div className="wev-phone">
              <div className="wev-phone-screen">
                <div className="wev-phone-heading">Recent transactions</div>
                <div className="wev-row"><div className="wev-icon"><Check size={15} /></div><div><b>2027-02 · MAYA</b><small>Dec 11, 2026</small></div><div className="wev-row-right">₱500</div></div>
                <div className="wev-row"><div className="wev-icon"><Check size={15} /></div><div><b>2027-01 · MAYA</b><small>Dec 10, 2026</small></div><div className="wev-row-right">₱500</div></div>
                <div className="wev-row"><div className="wev-icon"><Check size={15} /></div><div><b>2026-12 · GCASH</b><small>Dec 10, 2026</small></div><div className="wev-row-right">₱500</div></div>
                <div className="wev-row wev-all-caught-up"><div className="wev-icon"><ReceiptText size={15} /></div><div><b>0 outstanding</b><small>You're all caught up</small></div></div>
              </div>
            </div>
            <div className="wev-float wev-records-float"><ReceiptText size={14} /> Receipt saved</div>
            <img alt="" className="wev-cat wev-cat-records" src="/wevone-cat-pose.webp" />
          </article>

          <article className="wev-slide wev-slide-sand">
            <h2>Raise a concern, privately</h2>
            <p className="wev-slide-subtitle">Message HOA staff directly. No group chats, no public posts.</p>
            <div className="wev-phone">
              <div className="wev-phone-screen">
                <div className="wev-phone-heading">Submit a concern</div>
                <div className="wev-row wev-concern-category"><div className="wev-icon wev-orange"><Wrench size={15} /></div><div><small>Category</small><b>Maintenance</b></div></div>
                <div className="wev-row wev-concern-message"><small>Message</small><b>The street light near Block 5 has been out for three nights.</b></div>
                <div className="wev-due wev-send-concern"><div>Send to HOA</div></div>
                <div className="wev-row"><div className="wev-icon"><MessageCircle size={15} /></div><div><b>Drainage cleaning</b><small>In review</small></div></div>
              </div>
            </div>
            <img alt="" className="wev-cat wev-cat-concerns" src="/wevone-cat-wave.webp" />
          </article>

          <article className="wev-slide wev-slide-sand">
            <h2>Join Wood Estate Village</h2>
            <p className="wev-slide-subtitle">Verify your email, submit your household details, and wait for HOA approval.</p>
            <div className="wev-cta">
              <Link className="wev-cta-primary" to="/signup">Sign up</Link>
              <Link className="wev-cta-secondary" to="/login">Resident sign in</Link>
              <Link className="wev-cta-secondary" to="/map">View village map</Link>
            </div>
            <img alt="" className="wev-cat wev-cat-cta" src="/wevone-cat-wave.webp" />
          </article>
    </>
  )

  return (
    <main className="wev-carousel" data-reduced-motion={reducedMotion} data-theme={theme}>
      <section aria-label="WEVOne landing page" className="wev-carousel-track">
        <div className="wev-carousel-belt" ref={beltRef}>
          <div className="wev-slide-set">{slides}</div>
          <div aria-hidden="true" className="wev-slide-set" inert>{slides}</div>
        </div>
      </section>
    </main>
  )
}
