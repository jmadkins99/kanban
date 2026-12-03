// Read-only GET of one prod document: node read.js <path under documents/>, e.g. users/<uid>/kanban/board
const tok = require(process.env.USERPROFILE + '/.config/configstore/firebase-tools.json').tokens.access_token;
const base = 'https://firestore.googleapis.com/v1/projects/jmadkins-kanban/databases/(default)/documents/';
fetch(base + process.argv[2], { headers: { Authorization: 'Bearer ' + tok } })
  .then(r => r.text()).then(t => console.log(t));
