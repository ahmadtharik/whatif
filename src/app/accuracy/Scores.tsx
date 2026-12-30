'use client';

import { useState } from 'react';

interface Model {
  name: string;
  right: number;
  tries: number;
  seconds: string;
  misses: number[];
}

/** One bar per question for each model. Pointing at or tapping a bar names its question. */
export function Scores({ models, questions, times }: { models: Model[]; questions: string[]; times: number }) {
  const [hint, setHint] = useState<string>();
  const about = (model: Model, index: number) =>
    `“${questions[index]}” ${model.name} read it right ${
      model.misses[index] === 0 ? 'every time.' : `${times - model.misses[index]} of ${times} times.`
    }`;
  return (
    <>
      <ul aria-label="Scores by model" className="mt-8 border-t-2 border-[#6d6b63]">
        {models.map((model) => (
          <li
            key={model.name}
            className="grid items-center gap-x-7 gap-y-3 border-b border-edge py-4 md:grid-cols-[150px_minmax(0,1fr)_210px]"
          >
            <strong className="text-[21px] font-bold">{model.name}</strong>
            <div
              role="img"
              aria-label={`${model.misses.filter((missed) => missed === 0).length} of ${questions.length} questions right every time`}
              className="grid grid-cols-[repeat(25,minmax(0,1fr))] gap-1 sm:grid-cols-[repeat(50,minmax(0,1fr))]"
            >
              {model.misses.map((missed, index) => (
                <span
                  key={questions[index]}
                  data-missed={missed > 0 || undefined}
                  onPointerEnter={() => setHint(about(model, index))}
                  onPointerDown={() => setHint(about(model, index))}
                  className={`aspect-[1/1.9] outline-offset-2 hover:outline-2 hover:outline-ink ${missed > 0 ? 'bg-hot' : 'bg-ink/85'}`}
                />
              ))}
            </div>
            <p className="tabular-nums md:text-right">
              <strong className="block text-[21px] font-bold">
                {model.right} of {model.tries} right
              </strong>
              <span className="text-[15px] text-mute">{model.seconds} s to read, typically</span>
            </p>
          </li>
        ))}
      </ul>
      <p aria-hidden="true" className="mt-3.5 min-h-[3em] text-mute sm:min-h-[1.5em]">
        {hint ?? 'Point at or tap a bar to see its question.'}
      </p>
    </>
  );
}
