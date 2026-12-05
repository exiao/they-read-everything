// Day view mock. Bookings from the export, Tuesday 17 Nov, The Damp Corgi.
const HOUR = 70, START = 9, TABLES = [6, 164];
const bookings = [
  { time: '09:00', mins: 60, table: 0, dog: 'Biscuit', what: 'wash and dry' },
  { time: '10:00', mins: 30, table: 1, dog: 'Susan', what: 'nails' },
  { time: '10:30', mins: 90, table: 0, dog: 'Admiral', what: 'full groom, big' },
  { time: '13:00', mins: 60, table: 1, dog: 'Dr. Paws', what: 'de-shed' },
];
const day = document.getElementById('day');
const topOf = (t) => { const [h, m] = t.split(':').map(Number); return (h - START) * HOUR + (m / 60) * HOUR; };
const timeAt = (y) => { const m = Math.round(y / HOUR * 60); return String(START + Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); };

function draw() {
  day.innerHTML = '';
  for (const b of bookings) {
    const el = document.createElement('div');
    el.className = 'b';
    el.style.top = topOf(b.time) + 'px';
    el.style.left = TABLES[b.table] + 'px';
    el.style.height = (b.mins / 60) * HOUR + 'px';
    el.textContent = b.time + ' ' + b.dog + ', ' + b.what;
    el.onmousedown = (e) => drag(e, b, el);
    day.appendChild(el);
  }
}

// Mouse only. Snaps to 15 minutes on drop.
function drag(e, b, el) {
  const startY = e.clientY, startTop = topOf(b.time);
  const move = (m) => { el.style.top = startTop + (m.clientY - startY) + 'px'; };
  const up = (m) => {
    document.removeEventListener('mousemove', move);
    document.removeEventListener('mouseup', up);
    const y = startTop + (m.clientY - startY);
    // snap: quarter hours
    const snapped = Math.round(y / (HOUR / 4)) * (HOUR / 4) + HOUR / 4;
    b.time = timeAt(snapped);
    const x = m.clientX - day.getBoundingClientRect().left;
    b.table = x > 160 ? 1 : 0;
    draw();
  };
  document.addEventListener('mousemove', move);
  document.addEventListener('mouseup', up);
}

draw();
