# Ticket Management App (prototype)

Group 6: Ali, Prajwal, Sujal

Open `index.html` in a browser. No install or server is needed.
Run the logic checks with `node tests.js` (37 test cases).

## Demo accounts (fictional)
| Role | ID | Password |
|---|---|---|
| Driver | D1234 | drive123 |
| Driver | D5678 | drive456 |
| Officer | OFF01 | police123 |

Licence D9999 has no account yet, so it can be used to try registration.

## Limits
Data is kept in memory and resets on reload. Payments are simulated. The password
hash is for demonstration only. This is not a secure or production system.

## Files
- `model.js`: classes matching the class diagram, including the Publisher-Subscriber pattern
- `ui.js`, `index.html`: screens
- `tests.js`: test cases
