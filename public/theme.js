// Asettaa tallennetun teeman ennen sivun piirtämistä, jotta sivu ei välähdä väärän värisenä.
try {
  if (localStorage.getItem('connect.theme') === 'light') document.documentElement.dataset.theme = 'light';
} catch {}
