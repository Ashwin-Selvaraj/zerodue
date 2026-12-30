import 'package:flutter/material.dart';
import 'package:webview_flutter/webview_flutter.dart';
import 'package:webview_flutter_android/webview_flutter_android.dart';

import '../core/web_address.dart';

/// Builds the screen that shows the web app. Replaced in tests, which cannot run a real web view.
typedef WebAppBuilder = Widget Function(
  BuildContext context,
  String address,
  bool active,
  VoidCallback onChangeAddress,
);

Widget defaultWebApp(BuildContext context, String address, bool active,
        VoidCallback onChangeAddress) =>
    WebAppTab(
        address: address, active: active, onChangeAddress: onChangeAddress);

/// The ZeroDue web app, shown inside this app. It stays loaded when you switch tabs, keeps you
/// signed in between visits, and the phone's Back button goes back a page before leaving.
class WebAppTab extends StatefulWidget {
  const WebAppTab({
    super.key,
    required this.address,
    required this.active,
    required this.onChangeAddress,
  });

  final String address;

  /// Whether this tab is the one on screen (it stays alive underneath the others).
  final bool active;
  final VoidCallback onChangeAddress;

  @override
  State<WebAppTab> createState() => _WebAppTabState();
}

class _WebAppTabState extends State<WebAppTab> {
  late final WebViewController _web;
  int _progress = 0;
  bool _canGoBack = false;
  String? _problem;

  @override
  void initState() {
    super.initState();
    _web = WebViewController()
      ..setJavaScriptMode(JavaScriptMode.unrestricted)
      ..setNavigationDelegate(
        NavigationDelegate(
          onNavigationRequest: (request) {
            if (request.url == 'about:blank' ||
                sameSite(widget.address, request.url)) {
              return NavigationDecision.navigate;
            }
            _say('Links to other websites do not open here.');
            return NavigationDecision.prevent;
          },
          onPageStarted: (_) => setState(() => _problem = null),
          onProgress: (value) => setState(() => _progress = value),
          onPageFinished: (_) async {
            final back = await _web.canGoBack();
            if (mounted) setState(() => _canGoBack = back);
          },
          onWebResourceError: (error) {
            if (error.isForMainFrame ?? true) {
              setState(() => _problem = error.description);
            }
          },
        ),
      );
    final platform = _web.platform;
    if (platform is AndroidWebViewController) {
      // the web app and its API are on different ports; let the API's sign-in cookie through
      AndroidWebViewCookieManager(
              const PlatformWebViewCookieManagerCreationParams())
          .setAcceptThirdPartyCookies(platform, true);
    }
    _open();
  }

  Future<void> _open() async {
    // Let the web app know it is running inside the phone app.
    final agent = await _web.getUserAgent();
    if (agent != null && !agent.contains('ZeroDueApp')) {
      await _web.setUserAgent('$agent ZeroDueApp/1');
    }
    await _web.loadRequest(Uri.parse(widget.address));
  }

  @override
  void didUpdateWidget(WebAppTab old) {
    super.didUpdateWidget(old);
    if (old.address != widget.address) {
      setState(() => _problem = null);
      _open();
    }
  }

  void _say(String message) {
    if (!mounted) return;
    ScaffoldMessenger.of(context)
      ..hideCurrentSnackBar()
      ..showSnackBar(SnackBar(content: Text(message)));
  }

  Future<void> _back() async {
    if (await _web.canGoBack()) {
      await _web.goBack();
    }
  }

  @override
  Widget build(BuildContext context) {
    final loading = _progress < 100 && _problem == null;
    return PopScope(
      canPop: !(widget.active && _canGoBack),
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop && widget.active) _back();
      },
      child: SafeArea(
        child: Stack(
          children: [
            Positioned.fill(child: WebViewWidget(controller: _web)),
            if (loading) const LinearProgressIndicator(),
            if (_problem != null)
              Positioned.fill(
                child: _WebProblem(
                  address: widget.address,
                  detail: _problem!,
                  onRetry: () {
                    setState(() => _problem = null);
                    _web.reload();
                  },
                  onChangeAddress: widget.onChangeAddress,
                ),
              ),
          ],
        ),
      ),
    );
  }
}

class _WebProblem extends StatelessWidget {
  const _WebProblem({
    required this.address,
    required this.detail,
    required this.onRetry,
    required this.onChangeAddress,
  });
  final String address;
  final String detail;
  final VoidCallback onRetry;
  final VoidCallback onChangeAddress;

  @override
  Widget build(BuildContext context) {
    return ColoredBox(
      color: Theme.of(context).colorScheme.surface,
      child: ListView(
        padding: const EdgeInsets.all(24),
        children: [
          const SizedBox(height: 48),
          const Icon(Icons.cloud_off, size: 48),
          const SizedBox(height: 16),
          Text('Cannot open ZeroDue',
              style: Theme.of(context).textTheme.titleLarge),
          const SizedBox(height: 8),
          Text('The app could not reach $address.\n\n'
              'Check that you are online, that the server is running, and that the address is right. '
              'On a home network, the phone and the computer must be on the same Wi-Fi.'),
          const SizedBox(height: 8),
          Text(detail, style: Theme.of(context).textTheme.bodySmall),
          const SizedBox(height: 24),
          FilledButton(onPressed: onRetry, child: const Text('Try again')),
          const SizedBox(height: 8),
          OutlinedButton(
              onPressed: onChangeAddress,
              child: const Text('Change the address')),
        ],
      ),
    );
  }
}

/// Asks for the web app's address: shown when it is not known yet, and when it needs changing.
class WebAddressForm extends StatefulWidget {
  const WebAddressForm({
    super.key,
    required this.current,
    required this.onSave,
    this.onCancel,
  });

  final String? current;

  /// Returns a message when the address was not accepted, or null when it was saved.
  final Future<String?> Function(String raw) onSave;
  final VoidCallback? onCancel;

  @override
  State<WebAddressForm> createState() => _WebAddressFormState();
}

class _WebAddressFormState extends State<WebAddressForm> {
  late final TextEditingController _text;
  String? _problem;
  bool _busy = false;

  @override
  void initState() {
    super.initState();
    _text = TextEditingController(text: widget.current ?? '');
  }

  @override
  void dispose() {
    _text.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    setState(() {
      _busy = true;
      _problem = null;
    });
    final problem = await widget.onSave(_text.text);
    if (!mounted) return;
    setState(() {
      _busy = false;
      _problem = problem;
    });
  }

  @override
  Widget build(BuildContext context) {
    return SafeArea(
      child: ListView(
        padding: const EdgeInsets.all(24),
        children: [
          const SizedBox(height: 24),
          Text('Where is your ZeroDue web app?',
              style: Theme.of(context).textTheme.titleLarge),
          const SizedBox(height: 8),
          const Text(
            'This app shows ZeroDue itself. Enter the address you open it at in a browser, '
            'for example http://192.168.1.5:3000 on your home network, or https://app.example.com.',
          ),
          const SizedBox(height: 16),
          TextField(
            controller: _text,
            keyboardType: TextInputType.url,
            autocorrect: false,
            decoration: InputDecoration(
              labelText: 'Web app address',
              border: const OutlineInputBorder(),
              errorText: _problem,
            ),
          ),
          const SizedBox(height: 16),
          FilledButton(
            onPressed: _busy ? null : _save,
            child: Text(_busy ? 'Saving…' : 'Save'),
          ),
          if (widget.onCancel != null) ...[
            const SizedBox(height: 8),
            OutlinedButton(
                onPressed: widget.onCancel, child: const Text('Cancel')),
          ],
        ],
      ),
    );
  }
}
