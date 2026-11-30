// Apply the saved theme before first paint to avoid a light→dark flash.
try {
  var t = localStorage.getItem('chat.theme');
  if (t === 'dark' || (!t && matchMedia('(prefers-color-scheme: dark)').matches)) {
    document.documentElement.classList.add('dark');
  }
} catch (e) {}
