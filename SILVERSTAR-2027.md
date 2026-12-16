# SilverStar 2027 — Trip hub

## Branch
`feature/silverstar-trip-hub-2027` — based on the existing Who's Bringing What single-file app. Do not merge without a mobile smoke test and data review.

## Participant journey
1. Open an invitation link ending in `#e=silverstar2027`.
2. Enter a first name, then see the trip overview (Thursday Jan 28–Sunday Jan 31, SilverStar, BC).
3. RSVP from Home and optionally add a guest.
4. In **Cars**, find a driver or add a vehicle, set passenger seats and pickup/departure notes, and join or leave a car.
5. In **Bringing**, claim groceries, gear and other supplies (existing functionality).
6. In **Games**, check the optional house competitions and points.
7. In **More**, see Rooms, detailed Travel, To do, and Costs (existing sections remain intact).

## Known trip details
- Booked ski-in/ski-out connected duplex for up to approximately 22 people; hot tub and sauna, runs in the backyard, lunch stops at the house.
- Airbnb: https://www.airbnb.ca/rooms/1382108744325018989
- Thursday evening travel from Vancouver, Friday and Saturday skiing, Sunday drive home. Alternative: arrive Friday evening, ski Saturday and Sunday.
- Estimated drive 5–6+ hours in winter conditions.
- Lift tickets: https://www.skisilverstar.com/tickets-passes/winter-tickets/
- One- or two-day skiing; non-skiers welcome. Pets not permitted.
- Couples take bedroom priority; similar sleep schedules considered, air mattresses may be needed.
- Car placeholders: Pat, Jer, Thomas, Jonah and Nelson (rental). Passenger numbers and departures have **not** been invented.
- Game examples: headlamp toboggan race (only in permitted/safe conditions), karaoke panel, team theme, dinner judged under Ilya's rules, most improved skier, optional boat races, flip cup, stack cup, keg stand and beer bong. Darts-themed idea is unfinalized. Drinking participation is optional.

## Data and privacy
This app uses one existing Supabase event JSON blob per event. New car, room, team, game and points data lives inside the event blob, and all edits go through the existing `mutate()` read-modify-write flow. The invite link is not an authenticated secret: anyone with access to the link can view and potentially edit event data. A first name is convenience, not identity verification. Avoid storing telephone numbers, exact home addresses, payment details or other sensitive information in the shared event.

Existing rooms in an event are preserved; no private room list was available in the GitHub source, so bedroom allocations must be imported or entered before sharing. The new dedicated event is only initialized when its direct invitation link is opened; it must not replace an existing event.

## Test before merging
- Open invite on iPhone Safari and Chrome/Android: name prompt, readable hero, scrolling, bottom navigation, safe-area padding.
- Verify Home link buttons, RSVP and guest count.
- Two separate browsers: add a vehicle, edit seat count, join a car, remove a passenger, test full-car restriction and no duplicate passengers.
- Create/modify room assignments as organizer and verify they persist after reload and on another device.
- Create teams, assign captains, award/undo points and verify leaderboard.
- Check old events and all four legacy tabs (Bringing, To do, Travel, Costs) still work.
- Confirm live Supabase saving (not local demo mode) and reload persistence.
- Ensure no sensitive personal data is exposed; approve the anonymous-link security model.
- Confirm Vercel preview deploy and only then merge to main.
