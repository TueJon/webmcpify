export default {
  tools: {
    add_note: { check: ({ call }) => call({}) },
    say_nothing: { check: ({ fails }) => fails({}) },
    missing_tool: { check: () => {} },
  },
};
