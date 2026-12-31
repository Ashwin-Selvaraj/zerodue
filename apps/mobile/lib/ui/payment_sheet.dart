import 'package:flutter/material.dart';

import '../app_controller.dart';
import '../core/format.dart';
import '../core/models.dart';
import 'category_chooser.dart';
import 'zerodue_mark.dart';

/// What the sheet reports back when it closes, so the screen underneath can say what happened.
class PaymentSheetResult {
  const PaymentSheetResult(this.message);
  final String message;
}

/// Opens the "what was this payment for?" sheet for one captured payment: the screen a tapped
/// notification leads to.
Future<PaymentSheetResult?> showPaymentSheet(
  BuildContext context,
  AppController controller,
  String transactionId,
) =>
    showModalBottomSheet<PaymentSheetResult>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      builder: (context) =>
          PaymentSheet(controller: controller, transactionId: transactionId),
    );

class PaymentSheet extends StatefulWidget {
  const PaymentSheet(
      {super.key, required this.controller, required this.transactionId});
  final AppController controller;
  final String transactionId;

  @override
  State<PaymentSheet> createState() => _PaymentSheetState();
}

class _PaymentSheetState extends State<PaymentSheet> {
  late Future<Map<String, Object?>?> _payment = _find();
  String? _problem;
  bool _busy = false;
  List<QuickPick> _income = const [];
  List<PhoneProject> _projects = const [];
  String? _projectId;
  String? _stage;

  AppController get c => widget.controller;

  /// The payment, or null when it is no longer waiting (already categorised, or removed).
  /// Also loads what the choices need: income categories for money received, and active projects.
  Future<Map<String, Object?>?> _find() async {
    final items = await c.inbox();
    Map<String, Object?>? found;
    for (final item in items) {
      if (item['id'] == widget.transactionId) found = item;
    }
    if (found == null) return null;
    _projectId = found['projectId'] as String?;
    _stage = found['projectStage'] as String?;
    try {
      if (found['type'] == 'INCOME') {
        _income = await c.incomeCategories();
      } else {
        _projects = await c.activeProjects();
      }
    } on InboxUnavailable {
      // the choices are optional extras: category buttons still work without them
    }
    return found;
  }

  Future<void> _more({bool income = false}) async {
    final chosen = await chooseCategory(context, c, income: income);
    if (chosen != null && mounted) await _choose(chosen);
  }

  /// Tags the payment with a project and stage as soon as it is chosen.
  Future<void> _tag(String? projectId, {String? stage}) async {
    setState(() => _problem = null);
    final problem =
        await c.setProject(widget.transactionId, projectId, stage: stage);
    if (!mounted) return;
    setState(() {
      if (problem != null) {
        _problem = problem;
      } else {
        _projectId = projectId;
        _stage = projectId == null ? null : stage;
      }
    });
  }

  Future<void> _choose(QuickPick category) async {
    setState(() {
      _busy = true;
      _problem = null;
    });
    final problem = await c.categorise(widget.transactionId, category.id);
    if (!mounted) return;
    if (problem != null) {
      setState(() {
        _busy = false;
        _problem = problem;
      });
      return;
    }
    await c.reloadCounts();
    if (mounted) {
      Navigator.pop(
          context, PaymentSheetResult('Filed under ${category.name}.'));
    }
  }

  Future<void> _notAPayment() async {
    setState(() {
      _busy = true;
      _problem = null;
    });
    final problem = await c.ignore(widget.transactionId);
    if (!mounted) return;
    if (problem != null) {
      setState(() {
        _busy = false;
        _problem = problem;
      });
      return;
    }
    await c.reloadCounts();
    if (mounted) {
      Navigator.pop(
          context, const PaymentSheetResult('Marked as not a payment.'));
    }
  }

  @override
  Widget build(BuildContext context) {
    return SafeArea(
      child: Padding(
        padding: EdgeInsets.fromLTRB(
            16, 0, 16, 16 + MediaQuery.of(context).viewInsets.bottom),
        child: FutureBuilder<Map<String, Object?>?>(
          future: _payment,
          builder: (context, snapshot) {
            if (snapshot.connectionState != ConnectionState.done) {
              return const SizedBox(
                  height: 140,
                  child:
                      ZeroDueLoading(label: 'Loading this payment…', size: 56));
            }
            if (snapshot.hasError) {
              final error = snapshot.error;
              return _Message(
                title: 'Could not load this payment',
                body: error is InboxUnavailable
                    ? error.message
                    : 'Something went wrong. Try again.',
                action: TextButton(
                  onPressed: () => setState(() => _payment = _find()),
                  child: const Text('Try again'),
                ),
              );
            }
            final payment = snapshot.data;
            if (payment == null) {
              return _Message(
                title: 'Already done',
                body:
                    'This payment is already categorised, or was removed. Nothing more to do.',
                action: TextButton(
                    onPressed: () => Navigator.pop(context),
                    child: const Text('Close')),
              );
            }
            return _content(context, payment);
          },
        ),
      ),
    );
  }

  Widget _content(BuildContext context, Map<String, Object?> payment) {
    final amount = formatRupees(payment['amountPaise']! as int);
    final who = '${payment['merchant'] ?? payment['vpa'] ?? ''}'.trim();
    final income = payment['type'] == 'INCOME';
    final picks = c.session?.quickPicks ?? const <QuickPick>[];
    final theme = Theme.of(context);

    return Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(income ? '$amount received' : '$amount paid',
            style: theme.textTheme.headlineSmall),
        if (who.isNotEmpty) Text(who, style: theme.textTheme.bodyLarge),
        const SizedBox(height: 16),
        if (income) ...[
          Text('Where did it come from?', style: theme.textTheme.titleMedium),
          const SizedBox(height: 8),
          Wrap(
            spacing: 8,
            runSpacing: 4,
            children: [
              for (final q in _income)
                ActionChip(
                    label: Text(q.name),
                    onPressed: _busy ? null : () => _choose(q)),
              ActionChip(
                  label: Text(_income.isEmpty ? 'Choose…' : 'Another…'),
                  onPressed: _busy ? null : () => _more(income: true)),
            ],
          ),
        ] else ...[
          Text('What was this for?', style: theme.textTheme.titleMedium),
          const SizedBox(height: 8),
          Wrap(
            spacing: 8,
            runSpacing: 4,
            children: [
              for (final q in picks)
                ActionChip(
                    label: Text(q.name),
                    onPressed: _busy ? null : () => _choose(q)),
              ActionChip(
                  label: const Text('More…'), onPressed: _busy ? null : _more),
            ],
          ),
          if (_projects.isNotEmpty) ..._projectChoices(theme),
        ],
        if (_problem != null)
          Padding(
            padding: const EdgeInsets.only(top: 12),
            child: Text(_problem!,
                style: TextStyle(color: theme.colorScheme.error)),
          ),
        if (!income)
          Align(
            alignment: Alignment.centerLeft,
            child: TextButton(
                onPressed: _busy ? null : _notAPayment,
                child: const Text('Not a payment')),
          ),
      ],
    );
  }
}

extension on _PaymentSheetState {
  List<Widget> _projectChoices(ThemeData theme) {
    PhoneProject? chosen;
    for (final p in _projects) {
      if (p.id == _projectId) chosen = p;
    }
    return [
      const SizedBox(height: 16),
      Text('Part of a project?', style: theme.textTheme.titleMedium),
      const SizedBox(height: 8),
      Wrap(
        spacing: 8,
        runSpacing: 4,
        children: [
          ChoiceChip(
              label: const Text('None'),
              selected: _projectId == null,
              onSelected: (_) => _tag(null)),
          for (final p in _projects)
            ChoiceChip(
                label: Text(p.name),
                selected: _projectId == p.id,
                onSelected: (_) => _tag(p.id)),
        ],
      ),
      if (chosen != null && chosen.stages.isNotEmpty) ...[
        const SizedBox(height: 8),
        Wrap(
          spacing: 8,
          runSpacing: 4,
          children: [
            for (final stage in chosen.stages)
              ChoiceChip(
                  label: Text(stage),
                  selected: _stage == stage,
                  onSelected: (_) => _tag(chosen!.id, stage: stage)),
          ],
        ),
      ],
    ];
  }
}

class _Message extends StatelessWidget {
  const _Message(
      {required this.title, required this.body, required this.action});
  final String title;
  final String body;
  final Widget action;

  @override
  Widget build(BuildContext context) {
    return Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(title, style: Theme.of(context).textTheme.titleLarge),
        const SizedBox(height: 8),
        Text(body),
        const SizedBox(height: 8),
        action,
      ],
    );
  }
}
