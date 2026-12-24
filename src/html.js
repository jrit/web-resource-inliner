import path from "node:path";
import { htmlUnescape } from "escape-goat";
import * as htmlparser from "htmlparser2";
import inline from "./util.js";
import { inlineCss } from "./css.js";

// Quoted attribute values can contain ">", which doesn't end the tag.
// Only one alternative can match at any position, to avoid backtracking.
const attributes = `(?:[^<>=]|=(?!\\s*["'])|=\\s*(?:"[^"]*"|'[^']*'))*`;

const scriptRegex = new RegExp( `<script\\b${ attributes }>`, "gi" );
const linkRegex = new RegExp( `<link\\b${ attributes }>`, "g" );
const imgRegex = new RegExp( `<img\\b${ attributes }>`, "g" );
const useRegex = new RegExp( `<use\\b${ attributes }>(?:<\\/\\s*use>)?`, "gi" );

export default function html( options, callback )
{
    const settings = Object.assign( {}, inline.defaults, options );

    return inline.handleResult( inlineHtml( settings, inline.createLoader( settings ) ), settings, callback );
}

async function inlineHtml( settings, load )
{
    const content = settings.fileContent;
    const inlineAttributeRegex = new RegExp( settings.inlineAttribute, "i" );
    const inlineAttributeIgnoreRegex = new RegExp( settings.inlineAttribute + "-ignore", "i" );
    const removeAttributeRegex = new RegExp( " " + settings.inlineAttribute + "(?:-ignore)?" + inline.attrValueExpression, "gi" );
    const svgs = new Map();
    const edits = [];

    const replaceTags = ( tagRegex, limit, replace ) =>
    {
        for( const { 0: tag, index } of content.matchAll( tagRegex ) )
        {
            if( !inlineAttributeIgnoreRegex.test( tag ) && ( limit || inlineAttributeRegex.test( tag ) ) )
            {
                edits.push( replace( tag, index, index + tag.length ) );
            }
        }
    };

    const openTag = ( name, tag ) =>
    {
        const attrs = inline.getAttrs( tag, settings );
        return `<${ name }${ attrs ? " " + attrs : "" }`;
    };

    const replaceScript = async ( tag, start, tagEnd ) =>
    {
        const src = getUrl( tag, /(?<=[\s"'/])src\s*=\s*("|')([\s\S]+?)\1/i );
        const closeRegex = /<\/script>/gi;
        closeRegex.lastIndex = tagEnd;

        if( !src || !closeRegex.test( content ) )
        {
            return null;
        }

        const script = await transform( await load.text( src ), settings.scriptTransform );
        if( !script || inline.isTooLarge( script, settings.scripts ) )
        {
            return null;
        }

        return {
            start,
            end: closeRegex.lastIndex,
            text: `${ openTag( "script", tag ) }>\n${ escapeScriptEnd( script.toString() ) }\n</script>`,
            files: inline.getLocalFiles( src, settings )
        };
    };

    const replaceLink = async ( tag, start, end ) =>
    {
        const src = getUrl( tag, /(?<=[\s"'/])href\s*=\s*("|')([\s\S]*?)\1/ );
        if( !src || !/stylesheet/i.test( tag ) )
        {
            return null;
        }

        const link = await transform( await load.text( src ), settings.linkTransform );
        if( !link || inline.isTooLarge( link, settings.links ) )
        {
            return null;
        }

        const css = await inlineCss( Object.assign( {}, settings, {
            fileContent: link.toString(),
            rebaseRelativeTo: inline.isRemotePath( src ) && !inline.isRemotePath( settings.relativeTo ) ? src : path.relative( settings.relativeTo, settings.rebaseRelativeTo || path.join( settings.relativeTo, src, ".." + path.sep ) )
        } ), load );

        const escaped = escapeScriptEnd( css.content )
            .replace( /<\/(?=style)/gi, "<\\/" ) // Would close the <style> tag
            .replace( /\/\*[\s]*--[\s]*>*/gm, "/* - ->" );

        return {
            start,
            end,
            text: `${ openTag( "style", tag ) }>\n${ escaped }\n</style>`,
            files: [ ...inline.getLocalFiles( src, settings ), ...css.files ]
        };
    };

    const replaceImg = async ( tag, start, end ) =>
    {
        const src = getUrl( tag, /(?<=[\s"'/])src\s*=\s*("|')([\s\S]*?)\1/ );
        const datauri = src && await load.file( src );
        if( !datauri || inline.isTooLarge( datauri, settings.images ) )
        {
            return null;
        }

        // Remote servers control the MIME type, so it can contain anything
        const escaped = String( datauri ).replace( /"/g, "&quot;" ).replace( /</g, "&lt;" );

        return {
            start,
            end,
            text: `${ openTag( "img", tag ) } src="${ escaped }" />`,
            files: inline.getLocalFiles( src, settings )
        };
    };

    const replaceUse = async ( tag, start, end ) =>
    {
        const href = tag.match( /\bxlink:href\s*=\s*("|')([^"'#]+)#([^"'\s]*)\1\s*\/?>/i );
        if( !href )
        {
            return null;
        }

        const src = htmlUnescape( href[ 2 ] ).trim();
        const svg = await load.text( src );
        if( !svg || inline.isTooLarge( svg, settings.svgs ) )
        {
            return null;
        }

        if( !svgs.has( src ) )
        {
            svgs.set( src, htmlparser.parseDocument( svg.toString(), { xmlMode: true } ).children );
        }

        const element = htmlparser.DomUtils.getElements( { id: htmlUnescape( href[ 3 ] ).trim() }, svgs.get( src ) )[ 0 ];
        return element ? {
            start,
            end,
            text: htmlparser.DomUtils.getInnerHTML( element ),
            files: inline.getLocalFiles( src, settings )
        } : null;
    };

    replaceTags( scriptRegex, settings.scripts, replaceScript );
    replaceTags( linkRegex, settings.links, replaceLink );
    replaceTags( imgRegex, settings.images, replaceImg );
    replaceTags( useRegex, settings.svgs, replaceUse );

    return inline.applyEdits( content, await Promise.all( edits ), ( text ) => text.replace( removeAttributeRegex, "" ) );
}

function getUrl( tag, urlRegex )
{
    const found = tag.match( urlRegex );
    const url = found ? htmlUnescape( found[ 2 ] ).trim() : "";
    return url.startsWith( "#" ) ? "" : url;
}

function transform( content, fn )
{
    if( content === null || !fn )
    {
        return content;
    }

    return new Promise( ( resolve, reject ) =>
    {
        fn( content, ( err, transformed ) => err ? reject( err ) : resolve( transformed ) );
    } );
}

function escapeScriptEnd( content )
{
    return content.replace( /<\/script>/gi, "<\\/script>" );
}
