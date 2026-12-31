import 'package:flutter/material.dart';

import '../app_controller.dart';
import '../core/models.dart';

/// Lists every category and lets you type a new one. Returns the category picked or just added, or
/// null when closed. Adding a name that already exists picks that one instead of making a copy.
Future<QuickPick?> chooseCategory(
    BuildContext context, AppController controller,
    {bool income = false}) async {
  final List<QuickPick> all;
  try {
    all = income
        ? await controller.incomeCategories()
        : await controller.expenseCategories();
  } on InboxUnavailable catch (e) {
    if (context.mounted) {
      ScaffoldMessenger.of(context)
          .showSnackBar(SnackBar(content: Text(e.message)));
    }
    return null;
  }
  if (!context.mounted) return null;
  return showModalBottomSheet<QuickPick>(
    context: context,
    isScrollControlled: true,
    showDragHandle: true,
    builder: (context) =>
        _CategoryChooser(controller: controller, all: all, income: income),
  );
}

class _CategoryChooser extends StatefulWidget {
  const _CategoryChooser(
      {required this.controller, required this.all, required this.income});
  final AppController controller;
  final List<QuickPick> all;
  final bool income;

  @override
  State<_CategoryChooser> createState() => _CategoryChooserState();
}

class _CategoryChooserState extends State<_CategoryChooser> {
  final _name = TextEditingController();
  String? _problem;
  bool _busy = false;

  @override
  void dispose() {
    _name.dispose();
    super.dispose();
  }

  Future<void> _add() async {
    final name = _name.text.trim();
    if (name.isEmpty) {
      setState(() => _problem = 'Type a name for the new category.');
      return;
    }
    setState(() {
      _busy = true;
      _problem = null;
    });
    try {
      final made =
          await widget.controller.addCategory(name, income: widget.income);
      if (mounted) Navigator.pop(context, made);
    } on InboxUnavailable catch (e) {
      if (mounted) {
        setState(() {
          _busy = false;
          _problem = e.message;
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    return SafeArea(
      child: Padding(
        padding: EdgeInsets.only(
            left: 16,
            right: 16,
            bottom: MediaQuery.of(context).viewInsets.bottom),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
                widget.income ? 'Where did it come from?' : 'Choose a category',
                style: Theme.of(context).textTheme.titleLarge),
            const SizedBox(height: 12),
            Row(
              children: [
                Expanded(
                  child: TextField(
                    controller: _name,
                    textCapitalization: TextCapitalization.sentences,
                    textInputAction: TextInputAction.done,
                    onSubmitted: (_) => _add(),
                    decoration: InputDecoration(
                      labelText: 'Add a new category',
                      border: const OutlineInputBorder(),
                      errorText: _problem,
                    ),
                  ),
                ),
                const SizedBox(width: 8),
                FilledButton(
                    onPressed: _busy ? null : _add,
                    child: Text(_busy ? 'Adding…' : 'Add')),
              ],
            ),
            const SizedBox(height: 8),
            ConstrainedBox(
              constraints: BoxConstraints(
                  maxHeight: MediaQuery.of(context).size.height * 0.4),
              child: ListView(
                shrinkWrap: true,
                children: [
                  for (final c in widget.all)
                    ListTile(
                      dense: true,
                      title: Text(c.name),
                      onTap: () => Navigator.pop(context, c),
                    ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}
