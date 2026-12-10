// Works out and checks the address of the ZeroDue web app, which the app shows inside itself.

final _ipv4 = RegExp(r'^\d{1,3}(\.\d{1,3}){3}$');

/// Turns what was typed into an address the web view can open, or null if it is not one.
///
/// A bare name gets `https://`, except addresses that only exist on your own network
/// (an IP address, `localhost`, or a `.local` name), which get `http://` because they have no certificate.
String? cleanWebAddress(String raw) {
  var text = raw.trim().replaceAll(RegExp(r'/+$'), '');
  if (text.isEmpty) return null;
  if (!text.contains('://')) {
    final host = text.split('/').first.split(':').first.toLowerCase();
    final local =
        _ipv4.hasMatch(host) || host == 'localhost' || host.endsWith('.local');
    text = '${local ? 'http' : 'https'}://$text';
  }
  final uri = Uri.tryParse(text);
  if (uri == null ||
      !(uri.scheme == 'http' || uri.scheme == 'https') ||
      uri.host.isEmpty) {
    return null;
  }
  return text;
}

/// A guess for when the pairing did not say: the web app next to the API on this project's
/// usual development setup (API on port 4000, web app on 3000). Null when it cannot be guessed.
String? guessWebAddress(String apiUrl) {
  final uri = Uri.tryParse(apiUrl);
  if (uri == null || uri.host.isEmpty || uri.port != 4000) return null;
  return uri
      .replace(port: 3000, path: '')
      .toString()
      .replaceAll(RegExp(r'/+$'), '');
}

/// True when [url] is on the same site as [address]: same scheme, host and port.
bool sameSite(String address, String url) {
  final a = Uri.tryParse(address);
  final u = Uri.tryParse(url);
  if (a == null || u == null) return false;
  return a.scheme == u.scheme && a.host == u.host && a.port == u.port;
}
