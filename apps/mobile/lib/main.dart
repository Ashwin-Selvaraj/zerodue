import 'package:flutter/material.dart';
import 'package:flutter_local_notifications/flutter_local_notifications.dart';

import 'app_controller.dart';
import 'background.dart';
import 'core/capture.dart';
import 'core/notification_plan.dart';
import 'core/store.dart';
import 'platform/android_services.dart';
import 'platform/notifications.dart';
import 'ui/home_screen.dart';
import 'ui/pair_screen.dart';
import 'ui/theme.dart';
import 'ui/zerodue_mark.dart';

const appName = 'ZeroDue';
const appTagline = 'Track every rupee. Clear every loan.';

/// The entry point the Kotlin service runs in its headless engine when a bank message arrives.
@pragma('vm:entry-point')
Future<void> ingestMain() => runIngestBackground();

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  final store = await PrefsStore.open();
  final controller =
      AppController(CaptureService(store), const AndroidServices());
  await NotificationService.init(
    onTap: (NotificationResponse response) =>
        _openFromNotification(controller, response),
    onBackgroundAction: notificationAction,
  );
  // the app was closed and a notification opened it: go straight to that payment
  final launched = await NotificationService.launchPayload();
  if (launched != null) _openPayment(controller, launched);
  runApp(ZeroDueApp(controller: controller));
}

/// Tapping a notification asks about that payment. The category buttons on it are handled in the
/// background and never reach here.
void _openFromNotification(
    AppController controller, NotificationResponse response) {
  if (response.actionId != null && response.actionId!.isNotEmpty) return;
  _openPayment(controller, response.payload);
}

void _openPayment(AppController controller, String? payload) {
  if (isWarningPayload(payload)) {
    controller.openSavings();
    return;
  }
  final id = transactionOfPayload(payload);
  if (id.isEmpty) {
    controller.showTab(AppController.tabInbox);
  } else {
    controller.openPayment(id);
  }
}

class ZeroDueApp extends StatefulWidget {
  const ZeroDueApp({super.key, required this.controller});
  final AppController controller;

  @override
  State<ZeroDueApp> createState() => _ZeroDueAppState();
}

class _ZeroDueAppState extends State<ZeroDueApp> with WidgetsBindingObserver {
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    widget.controller.load();
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    // coming back to the app: pick up messages kept while it was closed, and send what is waiting
    if (state == AppLifecycleState.resumed) {
      widget.controller.load();
    }
  }

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: appName,
      theme: buildTheme(Brightness.light),
      darkTheme: buildTheme(Brightness.dark),
      home: ListenableBuilder(
        listenable: widget.controller,
        builder: (context, _) {
          final c = widget.controller;
          if (c.loading) {
            return const Scaffold(
                body: ZeroDueLoading(label: 'Opening ZeroDue…', size: 96));
          }
          return c.paired
              ? HomeScreen(controller: c)
              : PairScreen(controller: c);
        },
      ),
    );
  }
}
