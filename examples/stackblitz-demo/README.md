# ng-zoneless-doctor demo

A small Angular app to try [ng-zoneless-doctor](https://github.com/white-devil1/ng-zoneless-doctor) in your browser.

[![Open in StackBlitz](https://developer.stackblitz.com/img/open_in_stackblitz.svg)](https://stackblitz.com/github/white-devil1/ng-zoneless-doctor/tree/main/examples/stackblitz-demo)

The report runs by itself when the project opens. To run it again, type in the terminal:

```bash
npm start            # text report
npm run doctor:md    # Markdown report
npm run doctor:all   # show every finding
```

## Try it yourself

1. Open `src/app/orders.component.ts` and look at the findings for it.
2. Compare it with `src/app/orders-fixed.component.ts`: the same component using signals, with nothing flagged.
3. Fix something in `orders.component.ts`, for example turn `loading` into a signal, then run `npm start` again and watch the score go up.

This app is only for the scan. It is not meant to be built or served.
