import { mergeClasses } from '@expo/styleguide';

import { TALKS } from '~/public/static/talks';
import { SectionButton, SectionHeader } from '~/ui/components/Home/components';
import { A } from '~/ui/components/Text';

const HOME_TALKS_COUNT = 4;

export function LatestTalks() {
  const talks = TALKS.filter(talk => talk.home).slice(0, HOME_TALKS_COUNT);

  return (
    <>
      <SectionHeader
        title="Watch our latest talks"
        action={<SectionButton href="/additional-resources/#talks" label="view all" />}
      />
      <div className="grid grid-cols-2 gap-6 max-md:grid-cols-1 max-md:gap-4">
        {talks.map(({ title, event, description, videoId, thumbnail, link }) => (
          <A
            key={videoId}
            href={link ?? `https://www.youtube.com/watch?v=${videoId}`}
            openInNewTab
            isStyled
            className={mergeClasses(
              'flex items-start gap-4 rounded-lg border-[0.5px] border-default bg-default p-6 transition',
              'hocus:bg-subtle hocus:opacity-100'
            )}>
            <img
              src={
                thumbnail
                  ? `/static/thumbnails/${thumbnail}`
                  : `https://i.ytimg.com/vi_webp/${videoId}/mqdefault.webp`
              }
              alt=""
              loading="lazy"
              decoding="async"
              className="aspect-video w-30 shrink-0 rounded-sm object-cover"
            />
            <div className="flex flex-col gap-1">
              <span className="heading-base text-default">{title}</span>
              <span className="text-sm leading-[1.4] font-medium text-secondary">
                {description ? `${description} @ ${event}` : event}
              </span>
            </div>
          </A>
        ))}
      </div>
    </>
  );
}
