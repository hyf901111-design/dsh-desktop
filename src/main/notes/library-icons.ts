import watchlist from '../../../build/figma-component-library/watchlist.svg?raw'
import quote from '../../../build/figma-component-library/quote.svg?raw'
import indices from '../../../build/figma-component-library/indices.svg?raw'
import news from '../../../build/figma-component-library/news.svg?raw'
import announcements from '../../../build/figma-component-library/announcements.svg?raw'
import calendar from '../../../build/figma-component-library/calendar.svg?raw'
import custom from '../../../build/figma-component-library/custom.svg?raw'
import chevron from '../../../build/figma-component-library/chevron.svg?raw'
import plus from '../../../build/figma-workbench-icons/plus.svg?raw'

// These are the same source assets used by FinancialLibraryIcon in research.
export const noteLibraryIcons:Record<string,string> = {watchlist,quote,indices,futures:indices,news,announcements,calendar,custom,chevron,plus,
 disclosure:announcements,performance:quote,cashflow:indices,dividends:calendar,'research-reports':news,'financial-filings':announcements}
