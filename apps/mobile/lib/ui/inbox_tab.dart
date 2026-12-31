import 'package:flutter/material.dart';

import '../app_controller.dart';
import '../core/format.dart';
import 'category_chooser.dart';
import 'payment_sheet.dart';
import 'zerodue_mark.dart';

/// Payments waiting for a category, with the same one-tap buttons as the notification.
class InboxTab extends StatefulWidget {
  const InboxTab({super.key, required this.controller});
  final AppController controller;

  @override
  State<InboxTab> createState() => _InboxTabState();
}

class _InboxTabState extends State<InboxTab> {
  late Future<List<Map<String, Object?>>> _items = widget.controller.inbox();

  void _reload() {
    setState(() {
      _items = widget.controller.inbox();
    });
  }

  Future<void> _run(Future<String?> action) async {
    final problem = await action;
    if (!mounted) return;
    if (problem != null) {
      ScaffoldMessenger.of(context)
          .showSnackBar(SnackBar(content: Text(problem)));
    }
    _reload();
  }

  /// The full "what was this?" sheet: category (or income source) and project.
  Future<void> _details(String transactionId) async {
    final result =
        await showPaymentSheet(context, widget.controller, transactionId);
    if (!mounted) return;
    if (result != null) {
      ScaffoldMessenger.of(context)
          .showSnackBar(SnackBar(content: Text(result.message)));
    }
    _reload();
  }

  /// Offers every category, and a box to add a new one, for payments the buttons do not fit.
  Future<void> _more(String transactionId) async {
    final chosen = await chooseCategory(context, widget.controller);
    if (chosen == null || !mounted) return;
    await _run(widget.controller.categorise(transactionId, chosen.id));
  }

  @override
  Widget build(BuildContext context) {
    final picks = widget.controller.session?.quickPicks ?? const [];
    return RefreshIndicator(
      onRefresh: () async => _reload(),
      child: FutureBuilder(
        future: _items,
        builder: (context, snapshot) {
          if (snapshot.connectionState != ConnectionState.done) {
            return const ZeroDueLoading(label: 'Loading your inbox…');
          }
          if (snapshot.hasError) {
            final problem = snapshot.error is InboxUnavailable
                ? (snapshot.error! as InboxUnavailable).message
                : 'Could not load the inbox.';
            return ListView(padding: const EdgeInsets.all(16), children: [
              Text(problem),
              TextButton(onPressed: _reload, child: const Text('Try again'))
            ]);
          }
          final items = snapshot.data!;
          if (items.isEmpty) {
            return ListView(
                padding: const EdgeInsets.all(16),
                children: const [Text('All caught up.')]);
          }
          return ListView(
            padding: const EdgeInsets.all(16),
            children: [
              for (final t in items)
                Card(
                  child: Padding(
                    padding: const EdgeInsets.all(12),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          '${formatRupees(t['amountPaise']! as int)} ${(t['merchant'] ?? t['vpa'] ?? '')}'
                              .trim(),
                          style: Theme.of(context).textTheme.titleMedium,
                        ),
                        const SizedBox(height: 8),
                        if (t['type'] == 'INCOME')
                          FilledButton.tonal(
                            onPressed: () => _details(t['id']! as String),
                            child: const Text('Choose a category'),
                          )
                        else
                          Wrap(
                            spacing: 8,
                            children: [
                              for (final q in picks)
                                ActionChip(
                                  label: Text(q.name),
                                  onPressed: () => _run(widget.controller
                                      .categorise(t['id']! as String, q.id)),
                                ),
                              ActionChip(
                                label: const Text('More…'),
                                onPressed: () => _more(t['id']! as String),
                              ),
                              ActionChip(
                                label: const Text('Project…'),
                                onPressed: () => _details(t['id']! as String),
                              ),
                            ],
                          ),
                        TextButton(
                          onPressed: () => _run(
                              widget.controller.ignore(t['id']! as String)),
                          child: const Text('Not a payment'),
                        ),
                      ],
                    ),
                  ),
                ),
            ],
          );
        },
      ),
    );
  }
}
