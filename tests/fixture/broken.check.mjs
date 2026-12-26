export default {
  tools: {
    add_note: { check: ({ call }) => call({}) },
    say_nothing: { check: ({ fails }) => fails({}) },
    search_notes: { check: () => {} },
    missing_tool: { check: () => {} },
  },
};
