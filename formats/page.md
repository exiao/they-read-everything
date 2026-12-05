---
id: page
dim: 2
label: Page
file: index.html
maxMinutes: 3
makers: designer, engineer, marketer, expert
---
# Make: page

One self-contained **`index.html`** that the player would send to a colleague with no explanation. It shows one idea so that it is understood by looking and, where it helps, by pressing. A screen someone can react to. The before and after. The real numbers drawn so the argument is over. A small tool that does the job they keep asking for.

## Pick the right one thing

Say this sentence to yourself first: "When ___ opens this, they see ___ and then they ___." Everything that does not serve it stays out. If the job describes a product screen, build that screen and make it work, in the size people will use it (a phone screen is drawn at phone size, also on a desktop, with the empty room used for one line or left alone). If the job is an argument, make the picture that wins it. If it is a chore, make the tool.

## How it should feel

- **The first view does the work.** At 390x640 the point is made before anybody scrolls. At 1440x750 it is composed for the width: not a phone column marooned in white, not a stretched banner.
- **A look taken from the subject.** Choose colours and lettering from the place the work is about. Solid, confident colour. One accent with one meaning. Write the choice in one CSS comment at the top.
- **Letters.** System fonts only (no network), chosen on purpose: `Georgia, "Iowan Old Style", serif`, `"Avenir Next", "Segoe UI", sans-serif`, `"Gill Sans", Optima, sans-serif`, `ui-rounded, "SF Pro Rounded", sans-serif`. One or two families. Big steps in size. Body text 16px or more, secondary text not below 14px.
- **Drawn things.** Pictures are inline SVG or canvas that you draw: a calendar, a counter, a chair, a chart with the labels on the marks. Few, large, specific. A chart has one message and its title says it.
- **Something to do.** One or two controls that change what is shown straight away, with real consequences in the picture. Real `<button>` and `<input>` elements, 44px, visible focus, a pressed state.
- **Words:** under 120 on the first view, under 300 in all, unless the page is a tool full of their data.

## Truth

Facts about the player, their company and their customers come only from the job and the files. Recompute numbers from the source file and show both the count and what it was out of ("41 of 268"). Data that you must make up so the thing can be tried is labelled where it is seen, in a few words: "example bookings". A proposal is called a proposal. No invented testimonials, logos, percentages or results.

## Limits

One file. Inline CSS and JS. No network at all: no CDN, no web fonts, no remote images, no fetch. It runs inside a sandboxed frame: no localStorage, no cookies, no alert/confirm/prompt, no popups, no links that go anywhere, no form submits. Start with `<!doctype html>`, a viewport meta and a `<title>`. No horizontal scrolling at 390. Respect `prefers-reduced-motion`. No console errors. Around 200 to 350 lines: write it in one go, then fix.

## What bad looks like

A heading, a sentence and three cards. Any purple. Gradients on text. Frosted glass. Stat tiles with big numbers across the top. Little capitals above headings. Numbered sections. Emoji for icons. A coloured bar down the side of a box. Grey text on grey. Every section fading up. A "Get started" button that does nothing. A page *about* the idea where the idea itself should have been.

## Before you finish

Go through your own code as if you were the browser at 390 wide: does any row, label or fixed width overflow? Does each button have a handler that changes something visible? Is anything overlapping at 1440? Then read all the text once as the person it was made for.
