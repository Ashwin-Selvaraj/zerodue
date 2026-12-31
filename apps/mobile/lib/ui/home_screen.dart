import 'package:flutter/material.dart';

import '../app_controller.dart';
import '../core/models.dart';
import 'captures_tab.dart';
import 'inbox_tab.dart';
import 'payment_sheet.dart';
import 'test_tab.dart';
import 'web_tab.dart';

class HomeScreen extends StatefulWidget {
  const HomeScreen({
    super.key,
    required this.controller,
    this.webApp = defaultWebApp,
  });
  final AppController controller;

  /// Builds the screen showing the web app; tests replace it because a real web view cannot run there.
  final WebAppBuilder webApp;

  @override
  State<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends State<HomeScreen> {
  bool _changingAddress = false;
  bool _sheetOpen = false;

  AppController get c => widget.controller;

  Future<String?> _saveAddress(String raw) async {
    final problem = await c.setWebUrl(raw);
    if (problem == null && mounted) setState(() => _changingAddress = false);
    return problem;
  }

  /// The web app is kept alive underneath the other tabs, so switching does not reload it.
  Widget _appTab() {
    final address = c.webUrl;
    if (address == null || _changingAddress) {
      return WebAddressForm(
        current: address,
        onSave: _saveAddress,
        onCancel: address == null
            ? null
            : () => setState(() => _changingAddress = false),
      );
    }
    return widget.webApp(
      context,
      address,
      c.tab == AppController.tabApp,
      () => setState(() => _changingAddress = true),
      c.unpair,
      c.webNavigation,
    );
  }

  /// A tapped notification asked about a payment: open the sheet for it, once.
  void _openRequestedPayment() {
    if (_sheetOpen || c.paymentToOpen == null) return;
    _sheetOpen = true;
    WidgetsBinding.instance.addPostFrameCallback((_) async {
      final id = c.takePaymentToOpen();
      if (id == null || !mounted) {
        _sheetOpen = false;
        return;
      }
      final result = await showPaymentSheet(context, c, id);
      _sheetOpen = false;
      if (result != null && mounted) {
        ScaffoldMessenger.of(context)
            .showSnackBar(SnackBar(content: Text(result.message)));
      }
    });
  }

  @override
  Widget build(BuildContext context) {
    _openRequestedPayment();
    final onApp = c.tab == AppController.tabApp;
    final other = switch (c.tab) {
      AppController.tabCaptures => CapturesTab(
          controller: c,
          onChangeWebAddress: () => setState(() {
            _changingAddress = true;
            c.showTab(AppController.tabApp);
          }),
        ),
      AppController.tabInbox =>
        InboxTab(key: ValueKey('inbox-${c.pending}'), controller: c),
      AppController.tabTest =>
        TestTab(allowList: c.session?.allowList ?? Session.defaultAllowList),
      _ => const SizedBox.shrink(),
    };
    return PopScope(
      // Back from another tab returns to the app; Back from the app leaves it.
      canPop: onApp,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) c.showTab(AppController.tabApp);
      },
      child: Scaffold(
        appBar: onApp ? null : AppBar(title: const Text('ZeroDue')),
        body: Stack(
          children: [
            Offstage(offstage: !onApp, child: _appTab()),
            if (!onApp) other,
          ],
        ),
        bottomNavigationBar: NavigationBar(
          selectedIndex: c.tab,
          onDestinationSelected: c.showTab,
          destinations: const [
            NavigationDestination(
                icon: Icon(Icons.home_outlined), label: 'App'),
            NavigationDestination(
                icon: Icon(Icons.sms_outlined), label: 'Captures'),
            NavigationDestination(
                icon: Icon(Icons.inbox_outlined), label: 'Inbox'),
            NavigationDestination(
                icon: Icon(Icons.science_outlined), label: 'Test'),
          ],
        ),
      ),
    );
  }
}
