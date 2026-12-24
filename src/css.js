import path from "node:path";
import inline from "./util.js";

const urlRegex = /url\(\s?["']?([^)'"]+)["']?\s?\)/gi;

export default function css( options, callback )
{
    const settings = Object.assign( {}, inline.defaults, options );

    return inline.handleResult( inlineCss( settings, inline.createLoader( settings ) ), settings, callback );
}

export async function inlineCss( settings, load )
{
    const content = settings.rebaseRelativeTo ? rebase( settings.fileContent, settings.rebaseRelativeTo ) : settings.fileContent;
    const commentRegex = new RegExp( "\\/\\*\\s?" + settings.inlineAttribute + "(-ignore)?\\s?\\*\\/", "gi" );
    const restOfLineRegex = /.*/y;
    const edits = [];

    let lineEnd = -1;
    let lastInlineComment = -1;
    let lastIgnoreComment = -1;

    const replaceUrl = async ( src, start, end ) =>
    {
        const datauri = await load.file( src );
        if( !datauri || inline.isTooLarge( datauri, settings.images ) )
        {
            return null;
        }

        // Remote servers control the MIME type, so it can contain anything
        const text = `url("${ String( datauri ).replace( /["\\()]/g, "\\$&" ) }")`;
        return { start, end, text, files: inline.getLocalFiles( src, settings ) };
    };

    for( const found of content.matchAll( urlRegex ) )
    {
        const src = found[ 1 ];
        const start = found.index;
        const end = start + found[ 0 ].length;

        // Comments apply to all the URLs before them on a line, so look for them once per line
        if( end > lineEnd )
        {
            restOfLineRegex.lastIndex = end;
            lineEnd = end + restOfLineRegex.exec( content )[ 0 ].length;
            lastInlineComment = lastIgnoreComment = -1;

            for( const comment of content.slice( end, lineEnd ).matchAll( commentRegex ) )
            {
                if( comment[ 1 ] )
                {
                    lastIgnoreComment = end + comment.index;
                }
                else
                {
                    lastInlineComment = end + comment.index;
                }
            }
        }

        if( lastIgnoreComment < end && ( settings.images || lastInlineComment >= end ) && isFile( src ) )
        {
            edits.push( replaceUrl( src, start, end ) );
        }
    }

    return inline.applyEdits( content, await Promise.all( edits ) );
}

// Data URIs are already inlined, cid: references an email attachment, and
// url(#id) references an element in the document
function isFile( src )
{
    return !/^\s*(?:data:|cid:|#)/i.test( src );
}

function rebase( content, rebaseRelativeTo )
{
    return content.replace( urlRegex, ( match, src ) =>
    {
        if( inline.isRemotePath( src ) || !isFile( src ) )
        {
            return match;
        }

        if( !inline.isRemotePath( rebaseRelativeTo ) )
        {
            return `url("${ path.join( rebaseRelativeTo, src ).replace( /\\/g, "/" ) }")`;
        }

        try
        {
            return `url("${ inline.resolveUrl( rebaseRelativeTo, src ) }")`;
        }
        catch( err )
        {
            return match; // Leave URLs that can't be resolved as they are
        }
    } );
}
