// Runs on the "not found" page (public/404.html): an address written with capitals goes to its lowercase one, which
// opens the tool if it's one of the site's (/Earnings → /earnings); anything else goes to the home page.
(function () {
  var path = location.pathname
  var lower = path.toLowerCase()
  location.replace(lower !== path ? lower + location.search + location.hash : '/')
})()
