// Keep old password-recovery URLs working after moving sign-in to /app.
if (new URLSearchParams(location.search).has('reset')) {
 location.replace('/app?reset=1');
}
