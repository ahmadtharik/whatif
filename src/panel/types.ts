/** A prepared question. Its query is written by hand and goes through `parseQuery` like any other input. */
export interface Question {
  id: string;
  text: string;
  slider: {
    label: string;
    /** Percent sliders count in whole percents: 20 means 20%. */
    unit: 'dollars' | 'percent';
    min: number;
    max: number;
    step: number;
    /** The starting value. */
    value: number;
  };
  /** The raw query for `parseQuery` at this slider value. Returns a new object on every call. */
  toQuery(value: number): unknown;
}
